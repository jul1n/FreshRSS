import {enrich} from './library.js';
import {topics,classify,customRules} from './topics.js';
import * as device from './device.js';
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
for(const key of ['feeds','unread','stars','library','device']) {
	const b=button(t(key),'tab');
	b.dataset.key=key;
	b.onclick=()=>{scope=key;topic.value='all';page=1;load();};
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
const topic=$('#topic');
topic.add(option(t('topics'),'all'));
topics.forEach((v,i)=>topic.add(option(v[language],i)));
topic.add(option(t('unclassified'),'none'));
topic.onchange=()=>{page=1;load();};
function included(row) {
	if(topic.value==='all') return true;
	const hits=classify(row);
	return topic.value==='none' ? hits.length===0 : hits.some(h=>String(h.index)===topic.value);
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
	const hits=classify(r);
	if(hits.length) {
		const tags=node('div',null,'tags');
		for(const h of hits) {
			const badge=node('button',topics[h.index][language]);
			badge.title=t('reason')+' · '+h.match;badge.setAttribute('aria-label',badge.textContent+' · '+badge.title);
			badge.onclick=()=>{topic.value=String(h.index);if(scope==='device') page=1;load();};
			tags.append(badge);
		}
		card.append(tags);
	}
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
	if(r.summary) {
		const focus=button(t('focus'),'focus');
		focus.onclick=()=>openReader(rows.indexOf(r));
		card.querySelector('h2').after(focus);
	}
	enrich(card,r,{node,button,t,signal:controller.signal,report:data=>{report(data);updateMine(data);},local:scope==='device'});
	if(r.sources?.length>1) card.append(details('sources',r.sources));
	if(r.refs?.length) card.append(details('refs',r.refs,true));
	return card;
}
const reader=$('#reader'),group=$('#group');
let reading=0,startX=0,startY=0;
function openReader(index) {
	if(!rows[index])return;
	reading=index;
	const row=rows[index];
	const section=reader.querySelector('section');
	section.replaceChildren(node('small',row.source_name+' · '+row.date),node('h2',row.title),node('p',row.author),node('p',row.summary));
	if(row.note)section.append(node('blockquote',row.note));
	$('#previousPaper').disabled=index===0;
	$('#nextPaper').disabled=index===rows.length-1;
	if(!reader.open)reader.showModal();
	reader.setAttribute('aria-label',row.title||t('focus'));
	reader.scrollTop=0;
}
$('#close').onclick=()=>reader.close();
$('#previousPaper').onclick=()=>openReader(reading-1);
$('#nextPaper').onclick=()=>openReader(reading+1);
$('#more').onclick=()=>reader.classList.add('large');
$('#less').onclick=()=>reader.classList.remove('large');
reader.addEventListener('keydown',e=>{
	if(e.key==='ArrowRight')openReader(reading+1);
	if(e.key==='ArrowLeft')openReader(reading-1);
});
reader.ontouchstart=e=>{
	startX=e.touches[0].clientX;startY=e.touches[0].clientY;
};
reader.ontouchend=e=>{
	const end=e.changedTouches[0], dx=end.clientX-startX;
	if(!e.touches.length && Math.abs(dx)>90 && Math.abs(end.clientY-startY)<40 && !window.getSelection()?.toString())
		openReader(reading+(dx<0?1:-1));
};
window.addEventListener('scroll',()=>{$('#up').hidden=scrollY<650;},{passive:true});
$('#up').onclick=()=>scrollTo(0,0);
group.onchange=()=>{page=1;load();};
function resetMine() {
	$('#mine').hidden=group.hidden=true;
	$('#savedQueries').replaceChildren();$('#savedRules').replaceChildren();
	$('#rules').reset();$('#searches').reset();$('#rules').onsubmit=$('#searches').onsubmit=null;
	group.replaceChildren();
	customRules();refreshTopics();
}
function refreshTopics() {
	const previous=topic.selectedOptions[0]?.textContent;
	topic.replaceChildren(option(t('topics'),'all'));
	topics.forEach((v,i)=>topic.add(option(v[language],i)));
	topic.add(option(t('unclassified'),'none'));
	topic.value=[...topic.options].find(o=>o.textContent===previous)?.value||'all';
}
function updateMine(data) {
	customRules(data.rules);refreshTopics();
	const selectedGroup=group.value;
	const groups=[...new Set(data.items.flatMap(r=>r.groups||[]))].sort();
	group.replaceChildren(option(t('allGroups'),''),...groups.map(g=>option(g,g)));
	group.value=groups.includes(selectedGroup)?selectedGroup:'';
	for(const type of ['rules','searches']) {
		const dest=$(type==='rules'?'#savedRules':'#savedQueries');
		dest.replaceChildren();
		const panel=$('#'+type);
		const input=panel.querySelector('input');
		const values=data[type]||[];
		for(const value of values) {
			const run=button(value.name,'run'),del=button(t('delete'),'del');
			run.onclick=()=>{
				input.value=value.name;
				if(type==='rules') {
					panel.querySelector('textarea').value=value.words.split('|').join('\n');
					input.focus();return;
				}
				scope=value.scope;folderId=value.folder;
				form.elements.folder.hidden=true;
				for(const field of ['q','chron','mode','year']) form.elements[field].value=value[field];
				form.elements.doiOnly.checked=value.doiOnly;
				group.value=value.group;
				topic.value=[...topic.options].find(o=>o.textContent===value.topic)?.value||'all';
				page=1;load();
			};
			del.onclick=async()=>{
				if(!confirm(t('delete')+' '+value.name+' ?'))return;
				try {await device.preference(type,value.name,null);await load();} catch {warn();}
			};
			const line=node('div');line.append(run,del);dest.append(line);
		}
		panel.onsubmit=async e=>{
			e.preventDefault();
			const name=input.value.trim();
			if(!name || (values.some(v=>v.name===name) && !confirm(t('replace'))))return;
			const value=type==='rules'?{words:panel.querySelector('textarea').value.trim().split(/\n+/).join('|')}:
				{scope,folder:form.elements.folder.value||folderId,group:group.value,topic:topic.selectedOptions[0]?.textContent,
				q:form.elements.q.value,chron:form.elements.chron.value,mode:form.elements.mode.value,
				year:form.elements.year.value,doiOnly:form.elements.doiOnly.checked};
			try {updateMine(await device.preference(type,name,value));panel.reset();if(type==='rules') await load();} catch {warn();}
		};
	}
}
function clearPrivate() {
	reader.close();reader.querySelector('section').replaceChildren();
	controller?.abort();list.replaceChildren();active=null;
	$('.actions').hidden=$('#pager').hidden=$('#logout').hidden=$('#export-scope').hidden=true;
	$('#research').removeAttribute('data-csrf');$('#logout input').value='';
	form.elements.folder.replaceChildren(option(t('all'),0));
}
let viewer='', token='', rows=[], folderId='0';
const bus=window.BroadcastChannel ? new BroadcastChannel('strates:'+location.pathname) : null;
const info=$('#storage');
const warn=()=>{info.textContent=t('errorLocal');};
let generation=0;
function lockView() {
	generation++;
	device.close();clearPrivate();resetMine();rows=[];token=viewer='';
	$('#secret').value='';info.textContent='';
	form.elements.q.value='';folderId='0';page=1;
	$('#tools').hidden=true;$('#unlock').hidden=false;
	$('#save').hidden=$('#remove').hidden=true;
	status.textContent=t('connect');
}
if(bus) bus.onmessage=e=>{
	if(e.data===viewer || e.data===device.opened()) lockView();
};
function report(data) {
	if(!data || !device.opened()) return;
	info.textContent=[t('saved')+' '+data.items.length+' · '+Math.ceil(data.size/1024)+' '+t('kb'),
		t('pending')+' '+data.queue.length,
		data.gone?t('missing')+' '+data.gone:'',
		data.saved?t('stored')+' '+new Date(data.saved).toLocaleString(language):'',
		data.synced?t('sync')+' '+new Date(data.synced).toLocaleString(language):''].filter(Boolean).join('\n');
}
function controls() {
	const unlocked=!!device.opened();
	$('#mine').hidden=!unlocked;group.hidden=!unlocked||scope!=='device';
	$('#unlock').hidden=unlocked;
	$('#tools').hidden=!unlocked;
	$('#erase').hidden=!unlocked && !(viewer && viewer===device.last());
	$('#save').hidden=!unlocked||scope==='device';
	$('#remove').hidden=!unlocked||scope!=='device';
}
$('#unlock').onsubmit=async e=>{
	e.preventDefault();
	const secret=$('#secret').value;
	$('#secret').value='';
	const account=viewer||device.last();
	const attempt=generation;
	try {
		await device.unlock(account,secret,!!viewer);
		if(attempt!==generation || (viewer && viewer!==account)){device.close();return;}
		controls();report(await device.snapshot());
		if(scope==='device'||!viewer){scope='device';page=1;}
		await load();
	} catch {warn();}
};
$('#lock').onclick=()=>{lockView();controls();};
$('#erase').onclick=async()=>{
	const account=device.opened()||viewer;
	if(!account||!confirm(t('forget'))) return;
	try {await device.purge(account);bus?.postMessage(account);lockView();controls();} catch {warn();}
};
$('#logout').onsubmit=async e=>{
	e.preventDefault();
	const account=viewer;
	if(!account) return;
	if((device.opened()||device.last()===account) && !confirm(t('exit'))) return;
	const csrf=token;
	controller?.abort();
	try {
		if(window.indexedDB && navigator.locks) await device.purge(account);
		bus?.postMessage(account);lockView();
		$('#logout input').value=csrf;
		$('#logout').submit();
	} catch {warn();}
};
$('#sync').onclick=()=>load();
const selected=()=>rows.filter((_,i)=>list.children[i]?.querySelector('.pick:checked'));
$('#save').onclick=async()=>{
	const picks=selected();
	try {const stored=await device.remember(picks.length?picks:rows);report(stored);updateMine(stored);} catch {warn();}
};
$('#remove').onclick=async()=>{
	const keys=selected().map(x=>x.localKey);
	if(!keys.length || !confirm(t('confirmRemove'))) return;
	try {report(await device.remove(keys));page=1;await load();} catch {warn();}
};
async function change(action,owner,csrf) {
	if(!owner) throw Error();
	if(device.opened()===owner) {
		report(await device.enqueue(owner,action));
		report(await device.replay(owner,csrf));
	} else if(!csrf || await device.send(owner,csrf,action)!=='ok') throw Error();
	const row=rows.find(x=>x.id===action.id);
	if(row) row[action.kind]=action.state==='1';
}
function localData(data) {
	const term=form.elements.q.value.toLocaleLowerCase();
	const matches=data.items.filter(included).filter(r=>!group.value || r.groups?.includes(group.value)).filter(r=>[r.title,r.author,r.summary,r.doi,r.source_name,r.note,r.quote,...(r.groups||[])]
		.some(v=>v?.toLocaleLowerCase().includes(term)));
	const factor=form.elements.chron.value==='old'?1:-1;
	matches.sort((a,b)=>factor*a.date.localeCompare(b.date));
	page=Math.min(page,Math.max(1,Math.ceil(matches.length/20)));
	return {items:matches.slice((page-1)*20,page*20),more:page*20<matches.length,ready:true,folders:[]};
}
async function load() {
	const lib=scope==='library', local=scope==='device';
	if(!form.elements.folder.hidden && form.elements.folder.options.length>1) folderId=form.elements.folder.value||'0';
	const folder=folderId;
	clearPrivate();rows=[];
	controller=new AbortController();
	const {signal}=controller;
	$('h1').textContent=t(scope);
	for(const b of document.querySelectorAll('.tab')) b.setAttribute('aria-pressed',String(b.dataset.key===scope));
	form.elements.folder.hidden=lib||local;
	form.elements.year.hidden=form.elements.year.disabled=!lib;
	form.elements.doiOnly.parentElement.hidden=!lib;
	form.elements.mode.hidden=!lib||!lexical;
	form.elements.q.placeholder=t(lib||local?'search':'rssquery');
	const params=new URLSearchParams({c:'veille',a:'data',scope:local?'feeds':scope,page:local?1:page,q:local?'':form.elements.q.value,chron:form.elements.chron.value});
	if(lib) {
		if(form.elements.year.value) params.set('year',form.elements.year.value);
		if(form.elements.doiOnly.checked) params.set('doiOnly','1');
		params.set('mode',form.elements.mode.value);
	} else params.set('folder',folder);
	status.textContent=t('loading');$('#login').hidden=true;
	try {
		let data;
		if(!local || navigator.onLine) {
			let res;
			try {
				res=await fetch(endpoint+'?'+params,{signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]),cache:'no-store',redirect:'error'});
			} catch {
				if(!local || signal.aborted) throw Error();
			}
			if(res) {
				if(!res.ok || !res.headers.get('content-type')?.includes('application/json')) {
					if(!signal.aborted && (res.status===401 || res.status===403 || res.ok)) lockView();
					throw Error();
				}
				data=await res.json();
				if(signal.aborted) return;
				if(data.version!==1 || !data.csrf || !data.owner) throw Error();
				if((viewer && viewer!==data.owner)||(device.opened() && device.opened()!==data.owner)) {
					lockView();controls();scope='feeds';load();return;
				}
				viewer=data.owner;token=data.csrf;
				$('#logout input').value=token;$('#logout').hidden=false;
			}
		}
		controls();
		if(device.opened()) {
			const stored=(data && await device.replay(viewer,token)) || await device.snapshot();
			if(signal.aborted) return;
			report(stored);updateMine(stored);
			if(local) data=localData(stored);
			else for(const row of data.items) {
				for(const action of stored.before) if(row.id===action.id) row[action.kind]=action.state==='1';
			}
		} else if(local) {
			$('#device').open=true;status.textContent=t('unlock');return;
		}
		for(const f of data.folders) form.elements.folder.add(option(f.name,f.id));
		form.elements.folder.value=folder;
		if(lib) lexical=data.lexical;
		form.elements.mode.hidden=!lib||!lexical;
		status.textContent=!data.ready?t('off'):!data.items.length?t('empty'):local?t('device'):t('sync')+' '+new Date().toLocaleTimeString(language);
		rows=local?data.items:data.items.filter(included);
		$('#topic-label span').textContent=t(local?'localFilter':'current');
		if(!local && topic.value!=='all') status.textContent+= ' · '+rows.length+' / '+data.items.length;
		list.replaceChildren(...rows.map(article));
		$('.actions').hidden=!rows.length;
		$('#pager').hidden=!data.more&&page===1;
		$('#pager span').textContent=t('page')+' '+page;
		$('#prev').disabled=page===1;$('#next').disabled=!data.more;
		$('#research').dataset.folder=lib?'archive':local?'device':folder;
		const owner=local?device.opened():viewer, csrf=token;
		if(rows.length) bind(signal,a=>change(a,owner,csrf));
	} catch {
		if(signal.aborted) return;
		clearPrivate();status.textContent=t(navigator.onLine?'failed':'network');$('#login').hidden=false;
		if(!navigator.onLine && !local && device.last()){scope='device';page=1;load();}
	}
}
form.onsubmit=e=>{e.preventDefault();page=1;load();};
form.onreset=()=>queueMicrotask(()=>{topic.value='all';page=1;load();});
$('#prev').onclick=()=>{page--;load();scrollTo(0,0);};
$('#next').onclick=()=>{page++;load();scrollTo(0,0);};
$('#refresh').onclick=()=>load();
document.addEventListener('keydown',e=>{
	if(reader.open || e.altKey||e.ctrlKey||e.metaKey||e.target.matches('input,select,textarea')) return;
	if(e.key==='/'){e.preventDefault();form.elements.q.focus();return;}
	if(e.key==='j'||e.key==='k') {
		active=(e.key==='j'?active?.nextElementSibling:active?.previousElementSibling)||active||list.firstElementChild;
		active?.focus();
	} else if(e.key==='m'||e.key==='s') active?.querySelector('[data-kind="'+(e.key==='m'?'read':'star')+'"]')?.click();
});
window.addEventListener('pagehide',()=>{generation++;device.close();resetMine();rows=[];$('#secret').value='';info.textContent='';clearPrivate();});
window.addEventListener('pageshow',e=>{if(e.persisted) load();});
window.addEventListener('online',()=>load());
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
	if(document.visibilityState==='visible' && !reader.open && !$('#mine details[open]') && !list.querySelector('.pick:checked, details[open]') && !form.contains(document.activeElement)) load();
});
