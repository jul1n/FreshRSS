// One encrypted record per account. Serialize updates across tabs, including queue replay.
import {endpoint} from './config.js';

const namespace='strates-v4:'+new URL('.',location.href).pathname;
const encode=text=>new TextEncoder().encode(text);
const random=n=>crypto.getRandomValues(new Uint8Array(n));
const lock=fn=>navigator.locks.request(namespace,fn);
let session=null;
let db;
function storage(mode,request) {
	db??=new Promise((resolve,reject)=>{
		const open=indexedDB.open(namespace,1);
		open.onupgradeneeded=()=>open.result.createObjectStore('vaults');
		open.onsuccess=()=>resolve(open.result);
		open.onerror=()=>reject(open.error);
	});
	return db.then(database=>new Promise((resolve,reject)=>{
		const txn=database.transaction('vaults',mode);
		const result=request(txn.objectStore('vaults'));
		txn.oncomplete=()=>resolve(result.result);
		txn.onabort=()=>reject(txn.error);
	}));
}
const get=owner=>storage('readonly',store=>store.get(owner));
async function keyFor(secret,salt) {
	const root=await crypto.subtle.importKey('raw',encode(secret),'PBKDF2',false,['deriveKey']);
	return crypto.subtle.deriveKey({name:'PBKDF2',iterations:600000,hash:'SHA-256',salt},root,
		{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function encryption(owner,iv) {
	return {name:'AES-GCM',iv,additionalData:encode(owner)};
}
async function read(s,record) {
	const bytes=await crypto.subtle.decrypt(encryption(s.owner,record.iv),s.key,record.bytes);
	return JSON.parse(new TextDecoder().decode(bytes));
}
async function write(s,data) {
	const iv=random(12);
	const bytes=await crypto.subtle.encrypt(encryption(s.owner,iv),s.key,encode(JSON.stringify(data)));
	await storage('readwrite',store=>store.put({bytes,iv,salt:s.salt},s.owner));
	return bytes.byteLength;
}
export const opened=()=>session?.owner;
export const last=()=>localStorage.getItem(namespace);
export function close(){session=null;}
export function unlock(owner,secret,create) {
	return lock(async()=>{
		if(!owner || secret.length<10) throw Error();
		const record=await get(owner);
		if(!record && !create) throw Error();
		const salt=record?.salt||random(16);
		const s={owner,salt,key:await keyFor(secret,salt)};
		if(record) await read(s,record);
		else await write(s,{items:[],queue:[],saved:0,synced:0,gone:0});
		localStorage.setItem(namespace,owner);
		session=s;
	});
}
export function purge(owner) {
	close();
	return lock(async()=>{
		await storage('readwrite',store=>store.delete(owner));
		if(last()===owner) localStorage.removeItem(namespace);
	});
}
function access(operation) {
	const s=session;
	return lock(async()=>{
		if(!s || session!==s) throw Error();
		const record=await get(s.owner);
		if(!record){close();throw Error();}
		const data=await read(s,record);
		const before=data.queue.slice();
		const changed=operation && await operation(data);
		const size=changed ? await write(s,data) : record.bytes.byteLength;
		return {...data,size,before};
	});
}
export const snapshot=()=>access();
export function remember(items) {
	return access(data=>{
		const byKey=new Map(data.items.map(x=>[x.localKey,x]));
		for(const item of items) {
			const localKey=item.id ? 'rss:'+item.id : item.key;
			if(!localKey) throw Error();
			byKey.set(localKey,{...item,localKey});
		}
		if(byKey.size>500) throw Error();
		data.items=[...byKey.values()];
		data.saved=Date.now();
		return true;
	});
}
export function remove(keys) {
	return access(data=>{
		data.items=data.items.filter(x=>!keys.includes(x.localKey));
		return true;
	});
}
export async function send(owner,csrf,change) {
	const body=new URLSearchParams({...change,owner,_csrf:csrf});
	const res=await fetch(endpoint+'?c=veille&a=sync',{method:'POST',body,redirect:'error',
		credentials:'same-origin',signal:AbortSignal.timeout(10000)});
	const reply=await res.json();
	if(res.status===410 && reply.gone) return 'gone';
	if(!res.ok || !reply.ok) throw Error();
	return 'ok';
}
export function enqueue(owner,change) {
	if(owner!==opened()) throw Error();
	return access(data=>{
		data.queue=data.queue.filter(x=>x.id!==change.id || x.kind!==change.kind);
		data.queue.push({...change,uuid:crypto.randomUUID()});
		for(const row of data.items) if(row.id===change.id) row[change.kind]=change.state==='1';
		return true;
	});
}
export function replay(owner,csrf) {
	if(!owner || owner!==opened() || !csrf || !navigator.onLine) return;
	return access(async data=>{
		let changed=false;
		while(data.queue.length && owner===opened()) {
			try {
				const result=await send(owner,csrf,data.queue[0]);
				if(result==='gone') data.gone++;
				data.queue.shift();
				data.synced=Date.now();
				changed=true;
			} catch {break;}
		}
		return changed;
	});
}
