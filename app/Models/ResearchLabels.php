<?php
declare(strict_types=1);

final class FreshRSS_ResearchLabels {
	public static function get(string $key): string {
		static $catalogue = null;
		$catalogue ??= json_decode((string)file_get_contents(__DIR__ . '/research.json'), true, flags: JSON_THROW_ON_ERROR);
		$lang = substr(Minz_Translate::language(), 0, 2);
		return $catalogue[$key][$lang] ?? $catalogue[$key]['en'] ?? $key;
	}
}
