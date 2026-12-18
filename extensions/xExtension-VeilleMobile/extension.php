<?php
declare(strict_types=1);
require_once __DIR__ . '/lib/bootstrap.php';

final class VeilleMobileExtension extends Minz_Extension {
	public static string $css = '';
	public static string $js = '';

	#[\Override]
	public function init(): void {
		parent::init();
		$this->registerController('veille');
		$this->registerViews();
		self::$css = $this->getFileUrl('mobile.css');
		self::$js = $this->getFileUrl('mobile.js');
	}
}
