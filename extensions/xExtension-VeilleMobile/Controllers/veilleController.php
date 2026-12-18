<?php
declare(strict_types=1);

final class VeilleMobileView extends FreshRSS_View {
	/** @var list<array<string,mixed>> */
	public array $publications = [];
	public bool $archiveReady = false;
	public bool $wordsAvailable = false;
	public string $scope = 'feeds';
}

final class FreshExtension_veille_Controller extends FreshRSS_ActionController {
	public function __construct() {
		parent::__construct(VeilleMobileView::class);
	}

	#[\Override]
	public function firstAction(): void {
		if (!FreshRSS_Auth::accessNeedsLogin() || !FreshRSS_Auth::hasAccess()) {
			Minz_Error::error(403);
			exit;
		}
		header('Cache-Control: private, no-store');
		header('Referrer-Policy: no-referrer');
		$this->view->_layout(null);
	}

	public function indexAction(): void {
		$view = $this->view;
		if (!$view instanceof VeilleMobileView) {
			throw new LogicException();
		}
		$scope = Minz_Request::paramString('scope');
		$view->scope = in_array($scope,['unread','stars','library'],true) ? $scope : 'feeds';
		$page = max(1,min(100000,Minz_Request::paramInt('page')));
		$term = mb_substr(Minz_Request::paramString('q',plaintext:true),0,256);
		$offset = ($page-1)*20;
		$sort = Minz_Request::paramString('chron') === 'old' ? 'old' : 'recent';
		if ($view->scope !== 'library') {
			$state = match ($view->scope) {
				'unread'=>FreshRSS_Entry::STATE_NOT_READ,
				'stars'=>FreshRSS_Entry::STATE_FAVORITE,
				default=>FreshRSS_Entry::STATE_ALL,
			};
			$entries = FreshRSS_Factory::createEntryDao()->listWhere(
				type:Minz_Request::paramInt('folder') > 0 ? 'c' : 'a',
				id:max(0,Minz_Request::paramInt('folder')),state:$state,
				filters:$term === '' ? null : new FreshRSS_BooleanSearch($term),
				order:$sort === 'old' ? 'ASC' : 'DESC',limit:21,offset:$offset);
			foreach ($entries as $entry) {
				$view->publications[] = self::notice($entry);
			}
			$view->archiveReady = true;
			return;
		}
		$archive = new VeilleMobileDAO();
		$view->wordsAvailable = $archive->postgres();
		try {
			$view->publications = iterator_to_array($archive->records($term,
				$view->wordsAvailable && Minz_Request::paramString('mode') === 'words',21,$offset,
				Minz_Request::paramInt('year'),$sort,Minz_Request::paramBoolean('doiOnly')));
			$view->archiveReady = true;
		} catch (PDOException) {
			Minz_Log::warning('Veille Mobile: archive unavailable');
		}
	}

	/** JSON for the standalone reader. Identity is determined by firstAction and the session. */
	public function dataAction(): void {
		$this->indexAction();
		$v = $this->view;
		if (!$v instanceof VeilleMobileView) {
			throw new LogicException();
		}
		$folders = [];
		foreach (FreshRSS_Factory::createCategoryDao()->listSortedCategories(false) as $folder) {
			$folders[] = ['id'=>$folder->id(),'name'=>html_entity_decode($folder->name(), ENT_QUOTES | ENT_HTML5, 'UTF-8')];
		}
		$items = [];
		foreach (array_slice($v->publications,0,20) as $row) {
			$item = array_intersect_key($row, array_flip(['id','title','author','source_name','summary','doi','read','star']));
			$item['key'] = isset($row['work_key']) ? hash('sha256', $row['work_key']) : null;
			$item['date'] = $row['metadata']['published'] ?? (empty($row['published']) ? '' : gmdate('Y-m-d',(int)$row['published']));
			$item['link'] = preg_match('~^https?://~i',$row['link']) ? $row['link'] : '';
			$item['sources'] = array_column($row['sources'],'source_name');
			$item['science'] = array_intersect_key($row['metadata'] ?? [],array_flip([
				'publisher','volume','issue','page','article-number','published-online','published-print',
				'orcid','issn','language','type','updates','relation',
			]));
			$item['image'] = $row['image'] ?? null;
			$item['pdf'] = $row['pdf'] ?? null;
			$item['refs'] = $row['metadata']['reference_dois'] ?? [];
			$items[] = $item;
		}
		header('Content-Type: application/json; charset=utf-8');
		header('X-Content-Type-Options: nosniff');
		header('Cache-Control: private, no-store');
		echo json_encode(['version'=>1,'owner'=>self::owner(),'csrf'=>FreshRSS_Auth::csrfToken(),'folders'=>$folders,
			'ready'=>$v->archiveReady,'lexical'=>$v->wordsAvailable,'more'=>count($v->publications)>20,
			'items'=>$items],JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR);
		exit;
	}

	private static function owner(): string {
		return hash_hmac('sha256', 'strates-account:' . Minz_User::name(), FreshRSS_Context::systemConf()->salt);
	}

	/** Set the desired state. Replaying a confirmed change must not invert it. */
	public function syncAction(): void {
		header('Content-Type: application/json; charset=utf-8');
		header('Cache-Control: private, no-store');
		if (!Minz_Request::isPost() || !FreshRSS_Auth::isCsrfOk()
			|| !is_string($_POST['owner'] ?? null) || !hash_equals(self::owner(), $_POST['owner'])) {
			http_response_code(403);
			exit;
		}
		$id = $_POST['id'] ?? null;
		$kind = $_POST['kind'] ?? null;
		$state = $_POST['state'] ?? null;
		if (!is_string($id) || !preg_match('/^[0-9]{1,20}$/D', $id)
			|| !in_array($kind,['read','star'],true) || !in_array($state,['0','1'],true)) {
			http_response_code(400);
			exit;
		}
		$dao = FreshRSS_Factory::createEntryDao();
		$entry = $dao->searchById($id);
		if ($entry === null) {
			http_response_code(410);
			echo '{"gone":true}';
			exit;
		}
		$desired = $state === '1';
		if (($kind === 'read' ? $entry->isRead() : $entry->isFavorite()) !== $desired) {
			$updated = $kind === 'read' ? $dao->markRead($id,$desired) : $dao->markFavorite($id,$desired);
			if ($updated === false) {
				http_response_code(503);
				exit;
			}
		}
		echo '{"ok":true}';
		exit;
	}

	/** @return array<string,mixed> */
	private static function notice(FreshRSS_Entry $entry): array {
		$decode = static fn(string $text): string => html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
		$link = $decode($entry->link());
		$key = VeilleMobilePublication::key(0,$entry->guid(),$link);
		$title = $decode($entry->title());
		$source = parse_url($link,PHP_URL_HOST) ?: 'RSS';
		$image = $decode($entry->thumbnail()['url'] ?? '');
		$pdf = preg_match('~\.pdf(?:[?#]|$)~i',$link) ? $link : '';
		foreach ($entry->enclosures() as $file) {
			if (($file['type'] ?? '') === 'application/pdf') {
				$pdf = $decode($file['url']);
				break;
			}
		}
		return ['image'=>str_starts_with($image,'https://') ? $image : null,
			'pdf'=>str_starts_with($pdf,'https://') ? $pdf : null,'id'=>$entry->id(),'read'=>$entry->isRead(),'star'=>$entry->isFavorite(),'title'=>$title,'author'=>$decode(implode('; ',$entry->authors())),'source_name'=>$source,
			'published'=>$entry->date(true),'metadata'=>null,'link'=>$link,
			'doi'=>str_starts_with($key,'doi:') ? substr($key,4) : null,
			'summary'=>mb_substr(trim($decode(strip_tags($entry->content(false)))),0,4000),
			'sources'=>[['source_name'=>$source,'title'=>$title]]];
	}
}
