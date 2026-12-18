<?php
declare(strict_types=1);
// Generate a rollback-only smoke test for an empty, disposable PostgreSQL database.
require __DIR__.'/../../lib/Minz/ModelPdo.php';
require __DIR__.'/../../app/Models/ResearchDAO.php';
require __DIR__.'/../../app/SQL/install.sql.pgsql.php';
function emit(string $sql): void {
	$sql = str_replace(['`_', '`'], ['"demo_', '"'], $sql);
	echo str_replace("\n", ' ', preg_replace('/--[^\n]*/', '', $sql) ?? ''), ";\n";
}
emit('SET log_min_messages=notice');
emit('BEGIN');
if (!is_string($GLOBALS['SQL_CREATE_TABLES']) || !is_string($GLOBALS['SQL_DROP_TABLES'])) {
 throw new RuntimeException('Invalid schema');
}
$drop = $GLOBALS['SQL_DROP_TABLES'];
emit($GLOBALS['SQL_CREATE_TABLES']);
emit("INSERT INTO demo_feed(url,name,category) VALUES ('https://example.invalid','Essais',1)");
emit("INSERT INTO demo_entry(id,id_feed,guid,title,link) SELECT i,1,i::text,'Béton','demo' FROM generate_series(1,500) i");
foreach ([1,2] as $run) {
	foreach (FreshRSS_ResearchDAO::statements('pgsql') as $sql) {
		emit($sql);
	}
}
emit("INSERT INTO demo_entry(id,id_feed,guid,title,link) VALUES(501,1,'501','CPTu','demo')");
emit("UPDATE demo_entry SET title='Essai CPTu' WHERE id=501");
emit("DELETE FROM demo_entry");
emit(<<<'SQL'
DO $$ BEGIN
 IF (SELECT count(*) FROM demo_research WHERE title ILIKE '%BÉTON%') <> 500 OR (SELECT count(*) FROM demo_research) <> 501 OR (SELECT count(*) FROM demo_research WHERE title='Essai CPTu') <> 1
 THEN RAISE EXCEPTION 'FAILED'; END IF;
 RAISE NOTICE 'OK 501'; END $$
SQL);
emit('CREATE EXTENSION IF NOT EXISTS pg_trgm');
emit("INSERT INTO demo_research(feed_id,guid,source_name,title,author,link,work_key,summary) SELECT 2,i::text,'Journal',CASE WHEN i%1000=0 THEN 'Piezocone' ELSE 'Study' END||i,'Li','https://example.invalid/'||i,'rss:'||i,md5(i::text) FROM generate_series(1,100000) i");
foreach ([false,true] as $indexed) {
	if ($indexed) {
		foreach (FreshRSS_ResearchDAO::indexes() as $sql) {
			emit($sql);
		}
	}
	emit('ANALYZE demo_research');
	emit(<<<'SQL'
DO $$ DECLARE t timestamptz; n int; BEGIN
 FOR j IN 0..20 LOOP
 t:=clock_timestamp();
 SELECT count(*) INTO n FROM (SELECT * FROM demo_research WHERE work_key IS NOT NULL AND work_key IN (SELECT work_key FROM demo_research WHERE ((title || ' ' || coalesce(author,'') || ' ' || link || ' ' || coalesce(summary,'')) ILIKE '%piezocone%' ESCAPE '!' AND (title ILIKE '%piezocone%' ESCAPE '!' OR author ILIKE '%piezocone%' ESCAPE '!' OR link ILIKE '%piezocone%' ESCAPE '!' OR summary ILIKE '%piezocone%' ESCAPE '!')) OR work_key='doi:') ORDER BY work_key,feed_id,guid) s;
 IF n<>100 THEN RAISE EXCEPTION 'invalid count'; END IF;
 RAISE NOTICE 'run % ms %',j,extract(epoch from clock_timestamp()-t)*1000;
 END LOOP;
 RAISE NOTICE 'index bytes %',pg_indexes_size('demo_research');
END $$
SQL);
}
emit($drop);
emit('ROLLBACK');
