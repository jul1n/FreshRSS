<?php
declare(strict_types=1);

final class ResearchDAOTest extends PHPUnit\Framework\TestCase {
	public function testArchiveAfterPurge(): void {
		$db = new Minz_PdoSqlite('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
		$db->exec('CREATE TABLE feed(id INTEGER PRIMARY KEY,name TEXT); CREATE TABLE entry(id INTEGER PRIMARY KEY,id_feed INT,guid TEXT,title TEXT,author TEXT,link TEXT,date INT)');
		$db->exec("INSERT INTO feed VALUES(1,'Revue'),(2,'Bulletin'); INSERT INTO entry VALUES(1,1,'a','Béton armé','Li','https://example.org/a',1)");
		$archive = new FreshRSS_ResearchDAO(null, $db);
		$archive->enable();
		$archive->enable();
		self::assertCount(1, iterator_to_array($archive->records('BÉTON')));
		$db->exec("INSERT INTO entry VALUES(2,2,'a','CPTu 50%','Wu','https://example.org/b',2)");
		$db->exec("UPDATE entry SET title='Béton massif' WHERE id=1");
		$db->exec('DELETE FROM entry');
		self::assertCount(2, iterator_to_array($archive->records()));
		self::assertCount(1, iterator_to_array($archive->records('%')));
		self::assertCount(0, iterator_to_array($archive->records('armé')));
		self::assertCount(1, iterator_to_array($archive->records('massif')));
		self::assertCount(1, iterator_to_array($archive->records('wu')));
		self::assertCount(1, iterator_to_array($archive->records('example.org/b')));
	}

	public function testInvalidBackend(): void {
		$this->expectException(InvalidArgumentException::class);
		FreshRSS_ResearchDAO::statements('mysql');
	}
	public function testIdentity(): void {
		self::assertSame('10.1234/a.b', FreshRSS_Publication::doi('https://dx.doi.org/10.1234%2FA.B?ref=x'));
		self::assertSame('doi:10.1234/a', FreshRSS_Publication::key(2,'urn:doi:10.1234/A',''));
		self::assertStringStartsWith('rss:', FreshRSS_Publication::key(1,'10.1234/a','10.1234/b'));
		self::assertNotSame(FreshRSS_Publication::key(1,'a',''), FreshRSS_Publication::key(2,'a',''));
	}

	public function testCrossref(): void {
		$db = new Minz_PdoSqlite('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
		$db->exec('CREATE TABLE feed(id INTEGER PRIMARY KEY,name TEXT); CREATE TABLE entry(id INTEGER PRIMARY KEY,id_feed INT,guid TEXT,title TEXT,author TEXT,link TEXT,date INT)');
		$db->exec("INSERT INTO feed VALUES(1,'Revue'); INSERT INTO entry VALUES(1,1,'a','Essais','Li','https://doi.org/10.1234/A',1)");
		$archive = new FreshRSS_ResearchDAO(null, $db);
		$archive->enable();
		$item = ['DOI'=>'10.1234/a','published'=>['date-parts'=>[[2024,2]]],'reference'=>[['DOI'=>'10.1234/B']],'abstract'=>'<p>Argile</p>'];
		foreach (['Initial','Final'] as $title) {
			$item['title'] = [$title];
			self::assertSame(1,$archive->ingest(json_encode(['message'=>$item],JSON_THROW_ON_ERROR)));
		}
		try {
			$archive->ingest('{"message":{"items":[{"DOI":"10.1234/new"},{"DOI":"bad"}]}}');
			self::fail('Invalid item accepted');
		} catch (InvalidArgumentException $e) {
			self::assertCount(1,iterator_to_array($archive->records()));
		}
		$rows = iterator_to_array($archive->records('Essais'));
		self::assertCount(1,$rows);
		$row = $rows[0];
		self::assertSame('Final',$row['title']);
		self::assertSame('Argile',$row['summary']);
		self::assertNull($row['published']);
		self::assertIsArray($row['sources']);
		self::assertCount(2,$row['sources']);
		self::assertIsArray($row['metadata']);
		self::assertSame('2024-02',$row['metadata']['published']);
		self::assertSame(['10.1234/b'],$row['metadata']['reference_dois']);
	}
}
