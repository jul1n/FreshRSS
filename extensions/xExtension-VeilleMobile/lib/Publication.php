<?php
declare(strict_types=1);

final class VeilleMobilePublication {
	public static function doi(string $input): ?string {
		$s = trim($input);
		if (preg_match('~^https?://(?:dx\.)?doi\.org/([^?#]+)~i', $s, $m)) {
			$s = rawurldecode($m[1]);
		} else {
			$s = preg_replace('~^(?:urn:)?doi:\s*~i', '', $s) ?? '';
		}
		return strlen($s) <= 1024 && preg_match('~^10\.[0-9]{4,9}/[^\s\x00-\x1f]+$~Du', $s) === 1 ? strtolower($s) : null;
	}

	public static function key(int $feed, string $guid, string $link): string {
		$a = self::doi($guid);
		$b = self::doi($link);
		if (($a === null || $b === null || $a === $b) && ($a ?? $b) !== null) {
			return 'doi:' . ($a ?? $b);
		}
		return 'rss:' . hash('sha256', $feed . ':' . $guid);
	}

	private static function text(mixed $v): string {
		return is_string($v) ? trim(html_entity_decode(strip_tags($v), ENT_QUOTES | ENT_HTML5, 'UTF-8')) : '';
	}

	private static function first(mixed $v): string {
		return is_array($v) ? self::text($v[0] ?? null) : '';
	}

	private static function date(mixed $v): ?string {
		if (!is_array($v) || !is_array($v['date-parts'] ?? null)) {
			return null;
		}
		$p = $v['date-parts'][0] ?? null;
		if (!is_array($p) || !is_int($p[0] ?? null) || !is_int($p[1] ?? 1) || !is_int($p[2] ?? 1)
			|| !checkdate($p[1] ?? 1, $p[2] ?? 1, $p[0]) || $p[0] > 9999) {
			return null;
		}
		return sprintf('%04d', $p[0]) . (is_int($p[1] ?? null) ? sprintf('-%02d', $p[1]) : '') . (is_int($p[2] ?? null) ? sprintf('-%02d', $p[2]) : '');
	}

	/** @param array<mixed> $item
	 * @return list<int|string|null>
	 */
	public static function row(array $item): array {
		$doi = self::doi(is_string($item['DOI'] ?? null) ? $item['DOI'] : '');
		if ($doi === null) {
			throw new InvalidArgumentException('DOI absent ou invalide');
		}
		$authors = [];
		$orcid = [];
		foreach (is_array($item['author'] ?? null) ? $item['author'] : [] as $person) {
			if (!is_array($person)) {
				continue;
			}
			$name = trim(self::text($person['given'] ?? null) . ' ' . self::text($person['family'] ?? null));
			$authors[] = $name !== '' ? $name : self::text($person['name'] ?? null);
			$orcid[] = self::text($person['ORCID'] ?? null);
		}
		$refs = [];
		foreach (is_array($item['reference'] ?? null) ? $item['reference'] : [] as $ref) {
			if (is_array($ref) && is_string($ref['DOI'] ?? null)) {
				$id = self::doi($ref['DOI']);
				if ($id !== null) {
					$refs[$id] = true;
				}
			}
		}
		$date = self::date($item['published'] ?? null);
		$meta = ['published'=>$date,'authors'=>$authors,'orcid'=>$orcid,'reference_dois'=>array_keys($refs),
			'issn'=>is_array($item['ISSN'] ?? null) ? array_values(array_filter($item['ISSN'], 'is_string')) : []];
		foreach (['published-online','published-print','issued'] as $field) {
			$meta[$field] = self::date($item[$field] ?? null);
		}
		foreach (['type','volume','issue','page','article-number','publisher','language'] as $field) {
			$meta[$field] = self::text($item[$field] ?? null);
		}
		$meta['updates'] = $item['update-to'] ?? [];
		$meta['relation'] = $item['relation'] ?? [];
		$journal = self::first($item['container-title'] ?? null);
		$title = self::first($item['title'] ?? null);
		return [$doi, $journal !== '' ? $journal : 'Crossref', $title !== '' ? $title : $doi,
			implode('; ', $authors), 'https://doi.org/' . str_replace('%2F','/',rawurlencode($doi)),
			$date !== null && strlen($date) === 10 ? (new DateTimeImmutable($date . ' UTC'))->getTimestamp() : null, 'doi:' . $doi,
			json_encode($meta, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), self::text($item['abstract'] ?? null)];
	}
}
