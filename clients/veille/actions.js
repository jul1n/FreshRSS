'use strict';
export function bind(endpoint,signal) {
	const root = document.querySelector('#research');
	const papers = root?.querySelector('.papers');
	if (!papers) return;
	for (const b of root.querySelectorAll('.change')) {
		b.hidden = false;
		b.onclick = async () => {
			const read = b.dataset.kind === 'read';
			const state = b.dataset.state === '1' ? '0' : '1';
			const body = new URLSearchParams({_csrf:root.dataset.csrf, id:b.dataset.id,
				[read ? 'is_read' : 'is_favorite']:state});
			b.disabled = true;
			try {
				const response = await fetch(endpoint + '?c=entry&ajax=1&a=' + (read ? 'read' : 'bookmark'),
					{method:'POST', body, redirect:'error', credentials:'same-origin'});
				if (!response.ok) throw new Error();
				b.dataset.state = state;
				b.textContent = state === '1' ? b.dataset.on : b.dataset.off;
			} catch {
				b.textContent = b.dataset.error;
			} finally {
				b.disabled = false;
			}
		};
	}
	const toggle = root.querySelector('#switch-view');
	toggle.hidden = false;
	try { toggle.value = localStorage.getItem('strates.' + root.dataset.folder) || 'cards'; } catch {}
	const layout = () => {
		papers.className = 'papers ' + (toggle.value === 'list' ? 'compact' : toggle.value);
	};
	toggle.onchange = () => {
		layout();
		try { localStorage.setItem('strates.' + root.dataset.folder, toggle.value); } catch {}
	};
	layout();
	if (navigator.clipboard) {
		for (const b of root.querySelectorAll('.copy')) {
			b.hidden = false;
			b.onclick = async () => {
				const code = b.closest('article').querySelector('code');
				try {
					await navigator.clipboard.writeText(code.textContent);
					b.textContent = b.dataset.ok;
				} catch {
					const range = document.createRange();
					range.selectNodeContents(code);
					window.getSelection().removeAllRanges();
					window.getSelection().addRange(range);
				}
			};
		}
	}
	const selected = () => {
		const checked = [...papers.querySelectorAll('.pick:checked')];
		return checked.length ? checked.map(n => n.closest('article')) : papers.querySelectorAll('article');
	};
	const download = (body, type, filename) => {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([body], {type}));
		a.download = filename;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 30000);
	};
	for (const box of papers.querySelectorAll('.pick')) box.parentElement.hidden = false;
	root.querySelector('#export-scope').hidden = false;
	const offline = root.querySelector('#offline');
	offline.hidden = false;
	offline.onclick = () => {
		const doc = document.implementation.createHTMLDocument(root.querySelector('h1').textContent);
		doc.documentElement.lang = document.documentElement.lang;
		const meta = doc.createElement('meta');
		meta.setAttribute('charset', 'utf-8');
		doc.head.prepend(meta);
		const viewport = doc.createElement('meta');
		viewport.name = 'viewport';
		viewport.content = 'width=device-width, initial-scale=1';
		doc.head.append(viewport);
		const style = doc.createElement('style');
		style.textContent = 'body{font:1.1rem/1.6 system-ui;max-width:44rem;margin:auto;padding:1rem;overflow-wrap:anywhere}article{border-bottom:1px solid;padding:1rem 0}h2{font-size:1.3rem}';
		doc.head.append(style);
		for (const paper of selected()) {
			const article = doc.createElement('article');
			for (const sel of ['time','small span','h2','.authors','code','.abstract']) {
				const source = paper.querySelector(sel);
				if (!source) continue;
				const block = doc.createElement(sel === 'h2' ? 'h2' : 'p');
				block.textContent = source.textContent;
				article.append(block);
			}
			doc.body.append(article);
		}
		download('<!doctype html>' + doc.documentElement.outerHTML, 'text/html;charset=utf-8', 'FreshRSS.html');
	};
	const save = root.querySelector('#export-ris');
	save.hidden = false;
	save.onclick = () => {
		const lines = [];
		const add = (tag, value) => {
			if (value) lines.push(tag + '  - ' + value.replace(/[\r\n]+/g, ' ').trim());
		};
		for (const paper of selected()) {
			const text = selector => paper.querySelector(selector)?.textContent || '';
			add('TY', text('code') ? 'JOUR' : 'GEN');
			add('TI', text('h2'));
			add('JO', text('small span'));
			add('PY', text('time').slice(0, 4));
			for (const author of text('.authors').split('; ')) add('AU', author);
			add('DO', text('code'));
			add('AB', text('.abstract'));
			add('UR', paper.querySelector('h2 a')?.href);
			lines.push('ER  - ', '');
		}
		download(lines.join('\r\n'), 'application/x-research-info-systems', 'FreshRSS.ris');
	};
	if (!window.speechSynthesis) return;
	const synth = window.speechSynthesis;
	let active;
	const stop = () => {
		if (!active) return;
		active.textContent = active.dataset.start;
		active = null;
		synth.cancel();
	};
	window.addEventListener('pagehide', stop, {signal});
	signal.addEventListener('abort',stop,{once:true});
	const voices = () => {
		const local = synth.getVoices().filter(v => v.localService);
		const voice = local.find(v => v.lang.slice(0, 2) === document.documentElement.lang.slice(0, 2)) || local[0];
		for (const b of root.querySelectorAll('.speak')) {
			b.hidden = !voice;
			b.onclick = () => {
				const same = active === b;
				stop();
				if (same || !voice) return;
				const paper = b.closest('article');
				const utterance = new SpeechSynthesisUtterance([...paper.querySelectorAll('h2,.abstract')].map(n => n.textContent).join('. '));
				utterance.voice = voice;
				utterance.lang = voice.lang;
				active = b;
				b.dataset.start = b.textContent;
				b.textContent = b.dataset.stop;
				utterance.onend = utterance.onerror = () => {
					if (active === b) {
						b.textContent = b.dataset.start;
						active = null;
					}
				};
				synth.speak(utterance);
			};
		}
	};
	synth.addEventListener('voiceschanged', voices, {signal});
	voices();
}
