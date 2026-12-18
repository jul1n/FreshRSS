'use strict';
(() => {
	const root = document.querySelector('#research');
	const papers = root?.querySelector('.papers');
	if (!papers) return;
	const toggle = root.querySelector('#switch-view');
	toggle.hidden = false;
	try { toggle.value = localStorage.getItem('research.layout') || 'cards'; } catch {}
	const layout = () => {
		papers.className = 'papers ' + (toggle.value === 'list' ? 'compact' : toggle.value);
	};
	toggle.onchange = () => {
		layout();
		try { localStorage.setItem('research.layout', toggle.value); } catch {}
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
	const save = root.querySelector('#export-ris');
	save.hidden = false;
	save.onclick = () => {
		const lines = [];
		const add = (tag, value) => {
			if (value) lines.push(tag + '  - ' + value.replace(/[\r\n]+/g, ' ').trim());
		};
		for (const paper of papers.querySelectorAll('article')) {
			const text = selector => paper.querySelector(selector)?.textContent || '';
			add('TY', 'JOUR');
			add('TI', text('h2'));
			add('JO', text('small span'));
			add('PY', text('time').slice(0, 4));
			for (const author of text('.authors').split('; ')) add('AU', author);
			add('DO', text('code'));
			add('AB', text('.abstract'));
			add('UR', paper.querySelector('h2 a')?.href);
			lines.push('ER  - ', '');
		}
		const a = document.createElement('a');
		a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], {type:'application/x-research-info-systems'}));
		a.download = 'FreshRSS.ris';
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 30000);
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
	window.addEventListener('pagehide', stop);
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
	synth.addEventListener('voiceschanged', voices);
	voices();
})();
