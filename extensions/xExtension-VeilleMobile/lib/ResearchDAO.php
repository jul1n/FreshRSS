<?php
declare(strict_types=1);

/** Opt-in bibliographic mirror, separate from the disposable feed entries. */
final class VeilleMobileDAO extends Minz_ModelPdo {
	/** @return list<string> */
	public static function statements(string $driver): array {
		if (!in_array($driver, ['pgsql', 'sqlite'], true)) {
			throw new InvalidArgumentException('Use SQLite or PostgreSQL.');
		}
		$text = $driver === 'pgsql' ? 'TEXT COLLATE "pg_unicode_fast"' : 'TEXT';
		$sql = ['CREATE TABLE IF NOT EXISTS `_research` (
			feed_id BIGINT NOT NULL, guid TEXT NOT NULL, source_name TEXT NOT NULL,
			title ' . $text . ' NOT NULL, author ' . $text . ', link ' . $text . ' NOT NULL, published BIGINT,
			work_key TEXT, metadata TEXT, summary ' . $text . ',
			PRIMARY KEY (feed_id, guid))'];
		$sql[] = 'CREATE INDEX IF NOT EXISTS `_research_work` ON `_research` (work_key,feed_id,guid)';
		$sql[] = 'CREATE INDEX IF NOT EXISTS `_research_queue` ON `_research` (feed_id,guid) WHERE work_key IS NULL';
		$write = 'INSERT INTO `_research` (feed_id,guid,source_name,title,author,link,published)
			SELECT e.id_feed,e.guid,f.name,e.title,e.author,e.link,e.date
			FROM `_entry` e JOIN `_feed` f ON f.id=e.id_feed WHERE ';
		$update = ' ON CONFLICT (feed_id,guid) DO UPDATE SET source_name=excluded.source_name,
			title=excluded.title,author=excluded.author,link=excluded.link,published=excluded.published,work_key=NULL';
		$one = $write . 'e.id=NEW.id' . $update . ';';
		$events = ['INSERT', 'UPDATE OF guid,title,author,link,date,id_feed'];
		if ($driver === 'pgsql') {
			$sql[] = 'CREATE OR REPLACE FUNCTION `_research_sync`() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN '
				. $one . ' RETURN NEW; END; $$';
			$sql[] = 'CREATE OR REPLACE TRIGGER research_save AFTER ' . implode(' OR ', $events)
				. ' ON `_entry` FOR EACH ROW EXECUTE FUNCTION `_research_sync`()';
		} else {
			foreach ($events as $index => $event) {
				$sql[] = 'DROP TRIGGER IF EXISTS research_save' . $index;
				$sql[] = 'CREATE TRIGGER IF NOT EXISTS research_save' . $index . ' AFTER ' . $event
					. ' ON `_entry` FOR EACH ROW BEGIN ' . $one . ' END';
			}
		}
		$sql[] = $write . '1=1' . $update . ' WHERE `_research`.link IS DISTINCT FROM excluded.link
			OR `_research`.title IS DISTINCT FROM excluded.title OR `_research`.author IS DISTINCT FROM excluded.author
			OR `_research`.published IS DISTINCT FROM excluded.published OR `_research`.source_name IS DISTINCT FROM excluded.source_name';
		return $sql;
	}

	public function enable(bool $live = false): void {
		$this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
		$this->pdo->beginTransaction();
		try {
			$steps = self::statements($this->pdo->dbType());
			$this->pdo->exec(array_shift($steps) ?? throw new RuntimeException('Schema missing'));
			$this->upgrade();
			if (!$live) {
				// Keep archive indexes and the snapshot. Detach any existing live mirror.
				$detach = $this->postgres() ? [
					'DROP TRIGGER IF EXISTS research_save ON `_entry`',
					'DROP FUNCTION IF EXISTS `_research_sync`()',
				] : ['DROP TRIGGER IF EXISTS research_save0','DROP TRIGGER IF EXISTS research_save1'];
				$steps = array_merge(array_filter($steps, static fn(string $sql): bool => str_starts_with($sql,'CREATE INDEX ')),
					$detach, [end($steps)]);
			}
			foreach ($steps as $sql) {
				$this->pdo->exec($sql);
			}
			$this->pdo->commit();
		} catch (Throwable $e) {
			if ($this->pdo->inTransaction()) {
				$this->pdo->rollBack();
			}
			throw $e;
		}
	}

	private function upgrade(): void {
		$pg = $this->pdo->dbType() === 'pgsql';
		$columns = [];
		if (!$pg) {
			$st = $this->pdo->query('PRAGMA table_info(research)');
			if ($st === false) {
				throw new RuntimeException('Cannot read archive schema');
			}
			$columns = $st->fetchAll(PDO::FETCH_COLUMN, 1);
		}
		foreach (['work_key','metadata','summary'] as $name) {
			if (!in_array($name, $columns, true)) {
				$this->pdo->exec('ALTER TABLE `_research` ADD COLUMN ' . ($pg ? 'IF NOT EXISTS ' : '') . $name . ' TEXT'
					. ($pg && $name === 'summary' ? ' COLLATE "pg_unicode_fast"' : ''));
			}
		}
	}

	/** @return list<string> */
	public static function indexes(): array {
		return ["CREATE INDEX IF NOT EXISTS `_r_full` ON `_research` USING gin ((title || ' ' || coalesce(author,'') || ' ' || link || ' ' || coalesce(summary,'')) gin_trgm_ops)"];
	}

	private const VECTOR = "to_tsvector('simple'::regconfig, title || ' ' || coalesce(author,'') || ' ' || source_name || ' ' || coalesce(summary,''))";

	public static function lexicalIndex(): string {
		return 'CREATE INDEX IF NOT EXISTS `_research_words` ON `_research` USING gin (' . self::VECTOR . ')';
	}

	public function postgres(): bool {
		return $this->pdo->dbType() === 'pgsql';
	}

	public function lexical(): void {
		if (!$this->postgres()) {
			throw new RuntimeException('PostgreSQL required');
		}
		$this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
		$this->pdo->exec(self::lexicalIndex());
		$this->pdo->exec('ANALYZE `_research`');
	}

	public function optimize(): void {
		$this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
		if ($this->pdo->dbType() === 'pgsql') {
			foreach (self::indexes() as $sql) {
				$this->pdo->exec($sql);
			}
		}
		$this->resolve();
		$this->pdo->exec('ANALYZE `_research`');
	}

	/** @throws InvalidArgumentException */
	public function ingest(string $json): int {
		$data = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
		if (!is_array($data) || !is_array($data['message'] ?? null)) {
			throw new InvalidArgumentException('Crossref envelope required');
		}
		$msg = $data['message'];
		$items = isset($msg['DOI']) ? [$msg] : ($msg['items'] ?? null);
		if (!is_array($items) || !array_is_list($items)) {
			throw new InvalidArgumentException('Missing works');
		}
		$this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
		$st = $this->pdo->prepare('INSERT INTO `_research`
			(feed_id,guid,source_name,title,author,link,published,work_key,metadata,summary)
			VALUES (-1,?,?,?,?,?,?,?,?,?) ON CONFLICT (feed_id,guid) DO UPDATE SET
			source_name=excluded.source_name,title=excluded.title,author=excluded.author,link=excluded.link,
			published=excluded.published,work_key=excluded.work_key,metadata=excluded.metadata,
			summary=excluded.summary');
		if ($st === false) {
			throw new RuntimeException('Cannot import');
		}
		$this->pdo->beginTransaction();
		try {
			foreach ($items as $item) {
				if (!is_array($item)) {
					throw new InvalidArgumentException('Invalid work');
				}
				$st->execute(VeilleMobilePublication::row($item));
			}
			$this->pdo->commit();
		} catch (Throwable $e) {
			$this->pdo->rollBack();
			throw $e;
		}
		return count($items);
	}

	/** Resolve only new or changed RSS identities. Do not lose the original source. */
	private function resolve(): void {
		$update = $this->pdo->prepare('UPDATE `_research` SET work_key=? WHERE feed_id=? AND guid=? AND link=? AND work_key IS NULL');
		if ($update === false) {
			throw new RuntimeException('Archive unavailable');
		}
		do {
			$scan = $this->pdo->query('SELECT feed_id,guid,link FROM `_research` WHERE work_key IS NULL LIMIT 500');
			if ($scan === false) {
				throw new RuntimeException('Archive unavailable');
			}
			$batch = $scan->fetchAll(PDO::FETCH_NUM);
			if ($batch === []) {
				return;
			}
			$this->pdo->beginTransaction();
			try {
				foreach ($batch as $row) {
					if (!is_array($row) || !is_numeric($row[0] ?? null) || !is_string($row[1] ?? null) || !is_string($row[2] ?? null)) {
						throw new UnexpectedValueException('Invalid archive record');
					}
					$key = VeilleMobilePublication::key((int)$row[0], $row[1], $row[2]);
					$update->execute([$key,$row[0],$row[1],$row[2]]);
				}
				$this->pdo->commit();
			} catch (Throwable $e) {
				$this->pdo->rollBack();
				throw $e;
			}
		} while (count($batch) === 500);
	}

	/** @return Generator<int,array<string,mixed>> */
	public function records(string $term = '', bool $words = false, int $limit = 0, int $offset = 0, int $year = 0, string $sort = '', bool $doiOnly = false): Generator {
		$this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
		$this->resolve();
		$pg = $this->pdo->dbType() === 'pgsql';
		$sql = 'SELECT * FROM `_research` WHERE work_key IS NOT NULL';
		$args = [];
		if ($words && !$pg) {
			throw new InvalidArgumentException('PostgreSQL required');
		}
		if ($words && $term !== '') {
			$sql .= ' AND work_key IN (SELECT work_key FROM `_research` WHERE ' . self::VECTOR . " @@ websearch_to_tsquery('simple', ?))";
			$args[] = $term;
		} elseif ($pg && $term !== '') {
			$sql .= " AND work_key IN (SELECT work_key FROM `_research` WHERE ((title || ' ' || coalesce(author,'') || ' ' || link || ' ' || coalesce(summary,'')) ILIKE ? ESCAPE '!' AND (title ILIKE ? ESCAPE '!'
				OR author ILIKE ? ESCAPE '!' OR link ILIKE ? ESCAPE '!' OR summary ILIKE ? ESCAPE '!')) OR work_key=?)";
			$args = array_fill(0, 5, '%' . strtr($term, ['!'=>'!!','%'=>'!%','_'=>'!_']) . '%');
			$args[] = 'doi:' . (VeilleMobilePublication::doi($term) ?? '');
		}
		if ($doiOnly) {
			$sql .= " AND work_key LIKE 'doi:%'";
		}
		if ($year >= 1000 && $year <= 9998) {
			$sql .= ' AND work_key IN (SELECT work_key FROM `_research` WHERE (published >= ? AND published < ?) OR (published IS NULL AND metadata LIKE ?))';
			$args[] = (new DateTimeImmutable("$year-01-01 UTC"))->getTimestamp();
			$args[] = (new DateTimeImmutable(($year + 1) . '-01-01 UTC'))->getTimestamp();
			$args[] = '%"published":"' . $year . '%';
		}
		if ($sort !== '') {
			$direction = $sort === 'old' ? 'ASC' : 'DESC';
			$date = $pg
				? "coalesce(metadata::jsonb->>'published', to_char(to_timestamp(published) AT TIME ZONE 'UTC','YYYY-MM-DD'))"
				: "coalesce(json_extract(metadata,'$.published'), date(published,'unixepoch'))";
			$keys = str_replace('SELECT * FROM', "SELECT work_key, COALESCE(MAX(CASE WHEN feed_id=-1 THEN $date END), MAX($date)) AS newest FROM", $sql)
				. " GROUP BY work_key ORDER BY newest $direction NULLS LAST, work_key";
			if ($limit > 0 && ($pg || $term === '')) {
				$keys .= ' LIMIT ' . $limit . ' OFFSET ' . $offset;
				$offset = 0;
			}
			$sql = "SELECT r.* FROM `_research` r JOIN ($keys) k ON r.work_key=k.work_key
				ORDER BY k.newest $direction NULLS LAST,r.work_key,r.feed_id,r.guid";
		} else {
			if ($pg && $limit > 0) {
				$keys = str_replace('SELECT * FROM', 'SELECT DISTINCT work_key FROM', $sql);
				$sql = 'SELECT * FROM `_research` WHERE work_key IN (' . $keys . ' ORDER BY work_key LIMIT ' . $limit . ' OFFSET ' . $offset . ')';
				$offset = 0;
			}
			$sql .= ' ORDER BY work_key,feed_id,guid';
		}
		$st = $this->pdo->prepare($sql);
		$count = 0;
		if ($st === false || !$st->execute($args)) {
			throw new RuntimeException('Research query failed');
		}
		$record = null;
		$found = false;
		while (($row = $st->fetch(PDO::FETCH_ASSOC)) !== false) {
			if (!is_array($row) || !is_string($row['work_key'] ?? null)) {
				throw new UnexpectedValueException('Invalid record');
			}
			if ($record === null || $record['work_key'] !== $row['work_key']) {
				if ($record !== null && $found && $offset-- <= 0) {
					yield $record;
					if ($limit > 0 && ++$count >= $limit) {
						return;
					}
				}
				$record = $row;
				$record['doi'] = str_starts_with($row['work_key'], 'doi:') ? substr($row['work_key'],4) : null;
				$record['metadata'] = is_string($row['metadata']) ? json_decode($row['metadata'], true, 512, JSON_THROW_ON_ERROR) : null;
				$record['sources'] = [];
				$found = $pg || $term === '' || ($record['doi'] !== null && $record['doi'] === VeilleMobilePublication::doi($term));
			}
			$record['sources'][] = array_intersect_key($row, array_flip(['feed_id','guid','source_name','link','title']));
			$found = $found || self::contains($row, $term);
		}
		if ($record !== null && $found && $offset-- <= 0) {
			yield $record;
		}
	}

	/** @param array<mixed> $row */
	public static function contains(array $row, string $term): bool {
		foreach (['title','author','link','summary'] as $field) {
			if (is_string($row[$field] ?? null) && mb_stripos($row[$field], $term, 0, 'UTF-8') !== false) {
				return true;
			}
		}
		return false;
	}
}
