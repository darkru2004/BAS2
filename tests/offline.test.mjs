import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash,webcrypto} from 'node:crypto';
import vm from 'node:vm';
const source=await readFile(new URL('../sw.js',import.meta.url),'utf8');
const base='https://example.test/BAS2/';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const cacheStores=new Map();
const stringKey=v=>typeof v==='string'?v:(v.url||v.href);
const caches={async open(name){if(!cacheStores.has(name))cacheStores.set(name,new Map());const m=cacheStores.get(name);return {async match(k){return m.get(stringKey(k))?.clone()},async put(k,v){m.set(stringKey(k),v.clone())},async keys(){return [...m.keys()].map(url=>({url}))},async delete(k){return m.delete(stringKey(k))}}},async keys(){return [...cacheStores.keys()]},async delete(n){return cacheStores.delete(n)}};
let files={},build='',network=true,downloads=[],messages=[];
function worker(version,assets){
 build=version;files=assets;
 const handlers={};
 const self={registration:{scope:base},clients:{async matchAll(){return [{url:base,postMessage:m=>messages.push(m)}]},async claim(){}},addEventListener:(type,fn)=>handlers[type]=fn,skipWaiting(){}};
 const fetch=async url=>{
  if(!network)throw Error('offline');
  const u=new URL(stringKey(url)),p=u.href.slice(base.length).split('?')[0];
  if(p==='offline-manifest.json'){const list=Object.entries(files).map(([path,body])=>({path,bytes:Buffer.byteLength(body),sha256:digest(body)}));return new Response(JSON.stringify({build,files:list,totalBytes:list.reduce((s,f)=>s+f.bytes,0)}));}
  downloads.push(p);
  return Object.hasOwn(files,p)?new Response(files[p]):new Response('missing',{status:404});
 };
 vm.runInNewContext(source.replace('__BAS2_BUILD__',version),{self,caches,fetch,URL,Request,Response,Headers,Uint8Array,Map,Set,crypto:webcrypto,console});
 const fire=(name,fields={})=>{let result;handlers[name]({...fields,waitUntil:p=>result=p,respondWith:p=>result=p});return result;};
 return {install:()=>fire('install'),activate:()=>fire('activate'),get:(p,headers={})=>fire('fetch',{request:new Request(base+p,{headers})}),status:()=>fire('message',{data:{type:'BAS2_OFFLINE_STATUS'},source:{postMessage:m=>messages.push(m)}})};
}
test('full offline launch, range audio, hash-only updates, and isolated cache cleanup',async()=>{
 const assets={'index.html':'archive','data/games.json':'catalog','offline-games/game/index.html':'old game','offline-games/game/bgm.ogg':'0123456789','data/character-art/rapi.json':'portrait'};
 const legacy=await caches.open('boardarchive-s1-test');await legacy.put('https://example.test/keep',new Response('keep'));
 let w=worker('a',assets);await w.install();await w.activate();assert.equal(downloads.length,5);
 network=false;assert.equal(await (await w.get('')).text(),'archive');assert.equal(await (await w.get('offline-games/game/index.html?v=1&ui=2')).text(),'old game');
 const range=await w.get('offline-games/game/bgm.ogg',{Range:'bytes=2-5'});assert.equal(range.status,206);assert.equal(await range.text(),'2345');assert.equal(await (await w.get('data/games.json')).text(),'catalog');
 await w.status();assert.equal(messages.at(-1).ready,true);
 network=true;downloads=[];w=worker('b',{...assets,'offline-games/game/index.html':'new game'});await w.install();assert.deepEqual(downloads,['offline-games/game/index.html']);
 await w.activate();assert.equal((await caches.keys()).includes('bas2-shell-a'),false);assert.equal((await caches.keys()).includes('boardarchive-s1-test'),true);
 network=false;assert.equal(await (await w.get('offline-games/game/index.html')).text(),'new game');
});
