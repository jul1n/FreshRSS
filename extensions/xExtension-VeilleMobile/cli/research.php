#!/usr/bin/env php
<?php
declare(strict_types=1);
require dirname(__DIR__, 3) . '/cli/_cli.php';
require_once dirname(__DIR__) . '/lib/bootstrap.php';
$options = getopt('', ['user:', 'enable', 'live', 'export', 'search:', 'import-crossref:', 'optimize','lexical','words:']);
if (!is_array($options) || !is_string($options['user'] ?? null) || count($options) !== 2 ||
	(isset($options['search']) && (!is_string($options['search']) || trim($options['search']) === ''))) {
	fail('Usage: php cli/research.php --user USER (--enable | --live | --export | --search TEXT | --import-crossref FILE | --optimize | --lexical | --words TEXT)', 2);
}
$user = cliInitUser($options['user']);
$archive = new VeilleMobileDAO($user);
if (isset($options['import-crossref'])) {
	$path = $options['import-crossref'];
	if (!is_string($path) || ($path !== '-' && (str_contains($path, '://') || !is_file($path)))) {
		fail('Local file or stdin required', 2);
	}
	$json = $path === '-' ? stream_get_contents(STDIN) : file_get_contents($path);
	if (!is_string($json)) {
		fail('Cannot read file', 2);
	}
	echo $archive->ingest($json), " Crossref records processed\n";
} elseif (isset($options['lexical'])) {
	$archive->lexical();
	echo "OK\n";
} elseif (isset($options['optimize'])) {
	$archive->optimize();
	echo "OK\n";
} elseif (isset($options['enable']) || isset($options['live'])) {
	$archive->enable(isset($options['live']));
	echo "OK\n";
} else {
	$term = $options['search'] ?? $options['words'] ?? '';
	foreach ($archive->records(is_string($term) ? $term : '', isset($options['words'])) as $row) {
		echo json_encode($row, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR), "\n";
	}
}
