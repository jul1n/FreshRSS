<?php
declare(strict_types=1);
// Isolated benchmark. All writes are made to a new in-memory SQLite database.
require __DIR__.'/../../constants.php';
require LIB_PATH.'/lib_rss.php';
function measure(bool $enabled): void {
	$db = new Minz_PdoSqlite('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
	$db->exec("CREATE TABLE feed(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO feed VALUES(1,'Revue')");
	$db->exec('CREATE TABLE entry(id INTEGER PRIMARY KEY,id_feed INT,guid TEXT,title TEXT,author TEXT,link TEXT,date INT)');
	$archive = new FreshRSS_ResearchDAO(null, $db);
	if ($enabled) {
		$archive->enable();
	}
	$stmt=$db->prepare("INSERT INTO entry VALUES(?,1,?,?, 'Martin',?,1600000000)");
	if ($stmt === false) {
		throw new RuntimeException('Statement');
	}
	$t=hrtime(true);
	$db->beginTransaction();
	for ($i=0; $i<10000; $i++) {
		$stmt->execute([$i,'ref-'.$i,'Essais de chargement sur pieux en béton '.$i,'https://example.org/'.$i]);
	}
	$db->commit();
	$time=(hrtime(true)-$t)/1e6;
	$pages=$db->query('PRAGMA page_count');
	$block=$db->query('PRAGMA page_size');
	if ($pages === false || $block === false) {
		throw new RuntimeException('Size');
	}
	$n=0;
	if ($enabled) {
		$n=iterator_count($archive->records('BÉTON'));
		if ($n!==10000) {
			throw new RuntimeException('Count');
		}
	}
	printf("%d;%.2f;%d;%d\n",$enabled?1:0,$time,(int)$pages->fetchColumn()*(int)$block->fetchColumn(),$n);
}
Minz_Session::init('FreshRSS', true);
echo "archive;ms;octets;notices\n";
for ($i=0;$i<6;$i++) {
	measure($i%2===1);
	measure($i%2===0);
}
