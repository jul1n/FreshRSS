<?php
declare(strict_types=1);

class FreshRSS_research_Controller extends FreshRSS_ActionController {
	#[\Override]
	public function firstAction(): void {
		if (!FreshRSS_Auth::accessNeedsLogin() || !FreshRSS_Auth::hasAccess()) {
			Minz_Error::error(403);
			exit;
		}
		header('Cache-Control: private, no-store');
		header('Referrer-Policy: no-referrer');
	}

	public function indexAction(): void {
		FreshRSS_View::prependTitle(FreshRSS_ResearchLabels::get('name') . ' · ');
		FreshRSS_View::appendStyle(Minz_Url::display('/themes/research.css'));
		FreshRSS_View::appendScript(Minz_Url::display('/scripts/research.js'));
		$archive = new FreshRSS_ResearchDAO();
		$this->view->wordsAvailable = $archive->postgres();
		$page = max(1, min(100000, Minz_Request::paramInt('page')));
		$words = $archive->postgres() && Minz_Request::paramString('mode') === 'words';
		$term = mb_substr(Minz_Request::paramString('q', plaintext: true), 0, 256);
		try {
			$this->view->publications = iterator_to_array($archive->records($term, $words, 21, ($page - 1) * 20,
				Minz_Request::paramInt('year'), Minz_Request::paramString('chron') === 'old' ? 'old' : 'recent', Minz_Request::paramBoolean('doiOnly')));
			$this->view->archiveReady = true;
		} catch (PDOException $e) {
			Minz_Log::warning('Research archive unavailable (' . $e->getCode() . ')');
		}
	}
}
