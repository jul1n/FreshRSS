import {bind} from './actions.js';
import {endpoint} from './config.js';

const $ = s => document.querySelector(s);
const form = $('#filters'), list = $('.papers'), status = $('#status');
const labels = await fetch('./labels.json').then(r=>r.json());
let language = navigator.language.startsWith('fr') ? 'fr' : 'en';
try { language = localStorage.getItem('strates.lang') || language; } catch {}
const t = k => labels[k][language] || labels[k].en;
const node = (tag,text,cls) => {
	const n=document.createElement(tag);
	if (text != null) n.textContent=text;
	if (cls) n.className=cls;
	return n;
};
const option = (text,value) => new Option(text,value);
const button = (text,cls) => node('button',text,'btn '+cls);
let scope='feeds', page=1, active, controller, lexical=false;
document.documentElement.lang=language;
$('#lang').textContent=language==='fr'?'EN':'FR';
$('#lang').onclick=()=>{
	try {localStorage.setItem('strates.lang',language==='fr'?'en':'fr');} catch {return;}
	location.reload();
};
for (const el of document.querySelectorAll('[data-t]')) {
	const text=t(el.dataset.t);
	if (el.matches('select,input')) {
		el.setAttribute('aria-label',text);
		if (el.matches('input')) el.placeholder=text;
	} else el.textContent=text;
}
for(const v of ['cards','list','magazine','table']) $('#switch-view').add(option(t(v),v));
for(const key of ['feeds','unread','stars','library']) {
	const b=button(t(key),'tab');
	b.dataset.key=key;
	b.onclick=()=>{scope=key;page=1;load();};
	$('.spaces').append(b);
}
$('#fresh').href=$('#login').href=endpoint;
$('#logout').action=endpoint+'?c=auth&a=logout';
function details(label,values,doi=false) {
	const d=node('details');
	d.append(node('summary',t(label)+' ('+values.length+')'));
	for(const v of values) {
		const p=node('p');
		if(doi) {
			const a=node('a',v);
			a.href='https://doi.org/'+encodeURIComponent(v).replaceAll('%2F','/');
			a.target='_blank';a.rel='noreferrer';
			p.append(a);
		} else p.textContent=v;
		d.append(p);
	}
	return d;
}
function article(r) {
	const card=node('article'),meta=node('small'),check=node('input'),label=node('label');
	card.tabIndex=-1;
	check.type='checkbox';check.className='pick';
	label.append(check,' '+t('pick'));
	meta.append(node('time',r.date),' · ',node('span',r.source_name),label);
	const title=node('h2'),link=node('a',r.title||r.doi||r.link);
	if(/^https?:\/\//i.test(r.link)) {
		link.href=r.link;link.rel='noopener noreferrer';link.target='_blank';
		title.append(link);
	} else title.textContent=link.textContent;
	card.append(meta,title,node('p',r.author,'authors'));
	if(r.doi) {
		const copy=button(t('copy'),'copy');copy.hidden=true;copy.dataset.ok=t('copied');
		card.append(node('code',r.doi),copy);
	}
	if(r.id) for(const [kind,no,yes] of [['read','mark','unmark'],['star','star','unstar']]) {
		const b=button(t(r[kind]?yes:no),'change');
		Object.assign(b.dataset,{id:r.id,kind,state:r[kind]?'1':'0',on:t(yes),off:t(no),error:t('failed')});
		card.append(b);
	}
	if(navigator.share && link.href) {
		const share=button(t('share'),'share');
		share.onclick=()=>navigator.share({title:r.title,url:link.href}).catch(()=>{});
		card.append(share);
	}
	const speak=button(t('read'),'speak');speak.hidden=true;speak.dataset.stop=t('stop');card.append(speak);
	if(r.summary) {
		const body=node('details',null,'text');
		body.append(node('summary',t('open')),node('p',r.summary,'abstract'));
		card.append(body);
	}
	if(r.sources?.length>1) card.append(details('sources',r.sources));
	if(r.refs?.length) card.append(details('refs',r.refs,true));
	return card;
}
function clearPrivate() {
	controller?.abort();list.replaceChildren();active=null;
	$('.actions').hidden=$('#pager').hidden=$('#logout').hidden=$('#export-scope').hidden=true;
	$('#research').removeAttribute('data-csrf');$('#logout input').value='';
	form.elements.folder.replaceChildren(option(t('all'),0));
}
async function load() {
	const lib=scope==='library', folder=form.elements.folder.value||'0';
	clearPrivate();
	controller=new AbortController();
	const {signal}=controller;
	$('h1').textContent=t(scope);
	for(const b of document.querySelectorAll('.tab')) b.setAttribute('aria-pressed',String(b.dataset.key===scope));
	form.elements.folder.hidden=lib;
	form.elements.year.hidden=form.elements.year.disabled=!lib;
	form.elements.doiOnly.parentElement.hidden=!lib;
	form.elements.mode.hidden=!lib||!lexical;
	form.elements.q.placeholder=t(lib?'search':'rssquery');
	const params=new URLSearchParams({c:'veille',a:'data',scope,page,q:form.elements.q.value,chron:form.elements.chron.value});
	if(lib) {
		if(form.elements.year.value) params.set('year',form.elements.year.value);
		if(form.elements.doiOnly.checked) params.set('doiOnly','1');
		params.set('mode',form.elements.mode.value);
	} else params.set('folder',folder);
	status.textContent=t('loading');$('#login').hidden=true;
	try {
		const res=await fetch(endpoint+'?'+params,{signal,cache:'no-store',redirect:'error'});
		if(!res.ok) throw new Error();
		const data=await res.json();
		if(signal.aborted) return;
		if(data.version!==1 || !data.csrf) throw new Error();
		$('#research').dataset.csrf=$('#logout input').value=data.csrf;
		$('#logout').hidden=false;
		for(const f of data.folders) form.elements.folder.add(option(f.name,f.id));
		form.elements.folder.value=folder;
		if(lib) lexical=data.lexical;
		form.elements.mode.hidden=!lib||!lexical;
		status.textContent=!data.ready?t('off'):!data.items.length?t('empty'):t('sync')+' '+new Date().toLocaleTimeString(language);
		list.replaceChildren(...data.items.map(article));
		$('.actions').hidden=!data.items.length;
		$('#pager').hidden=!data.more&&page===1;
		$('#pager span').textContent=t('page')+' '+page;
		$('#prev').disabled=page===1;$('#next').disabled=!data.more;
		$('#research').dataset.folder=lib?'archive':folder;
		if(data.items.length) bind(endpoint,signal);
	} catch {
		if(signal.aborted) return;
		clearPrivate();status.textContent=t(navigator.onLine?'failed':'network');$('#login').hidden=false;
	}
}
form.onsubmit=e=>{e.preventDefault();page=1;load();};
form.onreset=()=>queueMicrotask(()=>{page=1;load();});
$('#prev').onclick=()=>{page--;load();scrollTo(0,0);};
$('#next').onclick=()=>{page++;load();scrollTo(0,0);};
$('#refresh').onclick=()=>load();
document.addEventListener('keydown',e=>{
	if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches('input,select,textarea')) return;
	if(e.key==='/'){e.preventDefault();form.elements.q.focus();return;}
	if(e.key==='j'||e.key==='k') {
		active=(e.key==='j'?active?.nextElementSibling:active?.previousElementSibling)||active||list.firstElementChild;
		active?.focus();
	} else if(e.key==='m'||e.key==='s') active?.querySelector('[data-kind="'+(e.key==='m'?'read':'star')+'"]')?.click();
});
window.addEventListener('pagehide',clearPrivate);
window.addEventListener('pageshow',e=>{if(e.persisted) load();});
window.addEventListener('online',load);
window.addEventListener('beforeinstallprompt',e=>{
	e.preventDefault();$('#install').hidden=false;
	$('#install').onclick=()=>{e.prompt();$('#install').hidden=true;};
});
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
load();

// A gesture only changes the local page. Remote writes always require a button or shortcut.
let start;
list.addEventListener('touchstart',e=>{
	const touch=e.touches[0];
	start=e.touches.length===1 && !e.target.closest('a,button,input,summary') ? [touch.clientX,touch.clientY] : null;
},{passive:true});
list.addEventListener('touchend',e=>{
	if(!start || e.touches.length || window.getSelection()?.toString()) return;
	const [x,y]=start;start=null;
	const touch=e.changedTouches[0], dx=touch.clientX-x;
	if(!$('#pager').hidden && Math.abs(dx)>95 && Math.abs(touch.clientY-y)<35) $(dx<0?'#next':'#prev').click();
},{passive:true});
document.addEventListener('visibilitychange',()=>{
	if(document.visibilityState==='visible' && !list.querySelector('.pick:checked, details[open]') && !form.contains(document.activeElement)) load();
});
