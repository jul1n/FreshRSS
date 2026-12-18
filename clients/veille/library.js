import * as device from './device.js';
const maximum=24*1024*1024;
const imageTypes=['image/png','image/jpeg','image/webp','image/gif'];
async function validate(blob) {
	if(!blob.size || blob.size>maximum) throw Error();
	if(blob.type==='application/pdf') {
		if(await blob.slice(0,5).text()!=='%PDF-') throw Error();
	} else {
		if(!imageTypes.includes(blob.type) || blob.size>5*1024*1024) throw Error();
		const img=await createImageBitmap(blob);
		const pixels=img.width*img.height;
		img.close();
		if(pixels>20000000) throw Error();
	}
	return blob;
}
async function download(url,type,signal) {
	if(!url.startsWith('https://')) throw Error();
	const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',
		signal:AbortSignal.any([signal,AbortSignal.timeout(25000)])});
	const mime=res.headers.get('content-type')?.split(';')[0];
	if(!res.ok || (type==='pdf'?mime!=='application/pdf':!imageTypes.includes(mime))) throw Error();
	const reader=res.body.getReader(),parts=[];
	let count=0;
	while(true) {
		const {value,done}=await reader.read();
		if(done) break;
		count+=value.byteLength;
		if(count>(type==='pdf'?maximum:5*1024*1024)){await reader.cancel();throw Error();}
		parts.push(value);
	}
	return validate(new Blob(parts,{type:mime}));
}

export function enrich(card,r,{node,button,t,signal,report,local}) {
	const info=r.science||{};
	const values=[];
	for(const field of ['publisher','volume','issue','page','article-number','language','type','issn','published-online','published-print','orcid']) {
		const v=Array.isArray(info[field])?info[field].filter(Boolean).join(', '):info[field];
		if(v) values.push(t(field)+' · '+v);
	}
	for(const u of info.updates||[]) values.push(t('update')+' · '+[u.type,u.DOI].filter(Boolean).join(' · '));
	for(const [type,rels] of Object.entries(info.relation||{})) {
		for(const rel of Array.isArray(rels)?rels:[]) if(rel.id) values.push(type+' · '+rel.id);
	}
	if(values.length) {
		const box=node('details');
		box.append(node('summary',t('science')));
		for(const text of values) box.append(node('p',text));
		card.append(box);
	}
	if(r.pdf?.startsWith('https://')) {
		const link=node('a',t('openPDF'),'btn');
		link.href=r.pdf;link.target='_blank';link.rel='noopener noreferrer';card.append(link);
	}
	if(!local) return;
	const editor=node('details',null,'editor');
	editor.append(node('summary',t('annotate')));
	const groups=node('input'),note=node('textarea'),quote=node('textarea');
	for(const [el,key,val,max] of [[groups,'groups',r.groups?.join(', '),256],[note,'note',r.note,6000],[quote,'quote',r.quote,1200]]) {
		el.maxLength=max;el.value=val||'';el.placeholder=t(key);el.setAttribute('aria-label',t(key));
		editor.append(el);
	}
	const capture=button(t('capture'),'capture'),save=button(t('record'),'record');
	const feedback=node('p');feedback.setAttribute('role','status');
	capture.onpointerdown=e=>e.preventDefault();
	capture.onclick=()=>{
		const selection=window.getSelection();
		if(selection?.rangeCount && card.contains(selection.anchorNode) && card.contains(selection.focusNode))
			quote.value=selection.toString().slice(0,1200);
	};
	function highlight() {
		const el=card.querySelector('.abstract');
		if(!el)return;
		el.textContent=r.summary;
		const i=r.quote?r.summary.indexOf(r.quote):-1;
		if(i>=0)el.replaceChildren(r.summary.slice(0,i),node('mark',r.quote),r.summary.slice(i+r.quote.length));
	}
	highlight();
	save.onclick=async()=>{
		try {
			const fields={note:note.value.trim(),quote:quote.value.trim(),groups:[...new Set(groups.value.split(',').map(g=>g.trim()).filter(Boolean))]};
			report(await device.edit(r.localKey,fields));
			Object.assign(r,fields);highlight();feedback.textContent=t('done');
		} catch {feedback.textContent=t('errorLocal');}
	};
	editor.append(capture,save,feedback);card.append(editor);
	const media=node('details',null,'media');
	const input=node('input'),msg=node('p'),files=node('div');
	input.type='file';input.accept='application/pdf,'+imageTypes.join(',');
	input.setAttribute('aria-label',t('attach'));
	msg.setAttribute('role','status');
	media.append(node('summary',t('attach')),node('p',t('rights')),input);
	function render() {
		files.replaceChildren();
		for(const f of r.files||[]) {
			const line=node('div'),open=button(f.name,'file'),erase=button(t('delete'),'delete');
			open.onclick=async()=>{
				try {
					const blob=await device.file(f);
					if(signal.aborted)return;
					const url=URL.createObjectURL(blob);
					signal.addEventListener('abort',()=>URL.revokeObjectURL(url),{once:true});
					if(f.type==='application/pdf') {
						const a=node('a',t('openPDF'));a.href=url;a.target='_blank';a.rel='noopener noreferrer';
						line.replaceChildren(a,erase);a.click();
					} else {
						const image=node('img');image.alt=f.name;image.src=url;line.replaceChildren(image,erase);
					}
				} catch {msg.textContent=t('errorLocal');}
			};
			erase.onclick=async()=>{
				if(!confirm(t('delete')+' '+f.name+' ?'))return;
				try {
					report(await device.detach(r.localKey,f.id));r.files=r.files.filter(x=>x.id!==f.id);render();
				} catch {msg.textContent=t('errorLocal');}
			};
			line.append(open,erase);files.append(line);
		}
	}
	async function add(promise,name) {
		msg.textContent=t('loading');
		try {
			const blob=await promise;
			if(signal.aborted)return;
			const data=await device.attach(r.localKey,blob,name);
			r.files=data.items.find(x=>x.localKey===r.localKey).files;
			report(data);render();msg.textContent=t('done');
		} catch {msg.textContent=t('mediaError');}
	}
	input.onchange=()=>{
		const file=input.files[0];
		if(file) add(validate(file),file.name);
		input.value='';
	};
	for(const kind of ['image','pdf']) if(r[kind]?.startsWith('https://')) {
		const get=button(t(kind),'fetch');
		get.onclick=()=>add(download(r[kind],kind,signal),kind==='pdf'?'article.pdf':t('image'));
		media.append(get);
	}
	media.append(msg,files);render();card.append(media);
}
