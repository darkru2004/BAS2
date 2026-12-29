// Complete versioned offline library. Only the online relay remains network-dependent.
const BUILD='__BAS2_BUILD__';
const PREFIX='bas2-shell-';
const META=PREFIX+BUILD;
const CONTENT='bas2-content-v1';
const scope=new URL(self.registration.scope);
const manifestURL=new URL('offline-manifest.json',scope).href;
const keyFor=entry=>{const u=new URL(entry.path,scope);u.searchParams.set('ba-hash',entry.sha256);return u.href;};
const canonical=path=>new URL(path,scope).href;
let manifestPromise=null, inflight=new Map();
async function digest(response){
 const bytes=await response.clone().arrayBuffer();
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function broadcast(message){
 for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true})){
  if(client.url.startsWith(scope.href))client.postMessage(message);
 }
}
function validateManifest(m){
 if(m?.build!==BUILD||!Array.isArray(m.files)||!m.files.length)throw Error('Offline manifest mismatch');
 const seen=new Set();
 for(const f of m.files){
  if(typeof f.path!=='string'||!f.path||f.path.startsWith('/')||f.path.includes('..')||/[?#]/.test(f.path)||!/^([a-f0-9]{64})$/.test(f.sha256)||!Number.isInteger(f.bytes)||f.bytes<0)throw Error('Invalid offline file');
  const u=canonical(f.path);
  if(!u.startsWith(scope.href)||seen.has(u))throw Error('Invalid or repeated offline URL');
  seen.add(u);
 }
 return m;
}
async function ensureFile(entry,content){
 const key=keyFor(entry);
 const old=await content.match(key);
 if(old)return old;
 if(inflight.has(key))return (await inflight.get(key)).clone();
 const task=(async()=>{
  // The content hash is the revision. Unchanged files never need another download.
  const response=await fetch(key,{cache:'reload',credentials:'same-origin'});
  if(!response.ok||await digest(response)!==entry.sha256)throw Error('Offline file verification failed: '+entry.path);
  await content.put(key,response.clone());
  return response;
 })();
 inflight.set(key,task);
 try{return (await task).clone();}finally{inflight.delete(key);}
}
async function readManifest(){
 if(!manifestPromise)manifestPromise=(async()=>{
  const cache=await caches.open(META), response=await cache.match(manifestURL);
  if(!response)throw Error('Offline manifest unavailable');
  const m=validateManifest(await response.json());
  return {m,byURL:new Map(m.files.map(f=>[canonical(f.path),f]))};
 })().catch(e=>{manifestPromise=null;throw e;});
 return manifestPromise;
}
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  try{
   const u=new URL(manifestURL);u.searchParams.set('v',BUILD);
   const response=await fetch(u,{cache:'no-store'});
   if(!response.ok)throw Error('Offline manifest unavailable');
   const m=validateManifest(await response.json());
   const content=await caches.open(CONTENT),meta=await caches.open(META);
   let done=0,bytes=0,downloaded=0,next=0;
   await broadcast({type:'BAS2_OFFLINE_PROGRESS',done,total:m.files.length,bytes,totalBytes:m.totalBytes,downloaded});
   const work=async()=>{
    while(next<m.files.length){
     const f=m.files[next++],cached=await content.match(keyFor(f));
     if(!cached){await ensureFile(f,content);downloaded+=f.bytes;}
     done++;bytes+=f.bytes;
     if(done%5===0||done===m.files.length)await broadcast({type:'BAS2_OFFLINE_PROGRESS',done,total:m.files.length,bytes,totalBytes:m.totalBytes,downloaded});
    }
   };
   await Promise.all(Array.from({length:4},work));
   await meta.put(manifestURL,new Response(JSON.stringify(m),{headers:{'Content-Type':'application/json'}}));
   await broadcast({type:'BAS2_OFFLINE_COMPLETE',total:m.files.length,totalBytes:m.totalBytes});
  }catch(e){await broadcast({type:'BAS2_OFFLINE_ERROR',message:String(e.message||e)});throw e;}
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const {m}=await readManifest(),content=await caches.open(CONTENT);
  const alive=new Set(m.files.map(keyFor));
  // The next complete manifest is activated before pruning obsolete versions.
  for(const request of await content.keys())if(!alive.has(request.url))await content.delete(request);
  for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==META)await caches.delete(name);
  await self.clients.claim();
 })());
});
self.addEventListener('message',event=>{
 if(event.data?.type==='BAS2_SKIP_WAITING')self.skipWaiting();
 if(event.data?.type==='BAS2_OFFLINE_STATUS'){
  event.waitUntil((async()=>{try{
   const {m}=await readManifest(),content=await caches.open(CONTENT);
   const keys=new Set((await content.keys()).map(x=>x.url));
   const ready=m.files.every(f=>keys.has(keyFor(f)));
   event.source?.postMessage({type:'BAS2_OFFLINE_STATUS',ready,total:m.files.length,totalBytes:m.totalBytes});
  }catch(e){event.source?.postMessage({type:'BAS2_OFFLINE_STATUS',ready:false});}})());
 }
});
async function withRange(request,response){
 const range=request.headers.get('Range');
 if(!range)return response;
 const match=/^bytes=(\d*)-(\d*)$/.exec(range);
 if(!match)return new Response(null,{status:416});
 const buffer=await response.arrayBuffer(),length=buffer.byteLength;
 let start=match[1]?Number(match[1]):Math.max(0,length-Number(match[2])),end=match[1]&&match[2]?Math.min(length-1,Number(match[2])):length-1;
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=length||end<start)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+length}});
 const headers=new Headers(response.headers);headers.delete('Content-Encoding');headers.delete('Content-Length');
 headers.set('Content-Range','bytes '+start+'-'+end+'/'+length);headers.set('Content-Length',String(end-start+1));headers.set('Accept-Ranges','bytes');
 return new Response(buffer.slice(start,end+1),{status:206,headers});
}
async function serve(request,u){
 try{
  const {byURL}=await readManifest();
  const entry=byURL.get(u.href);
  if(!entry)return fetch(request);
  const content=await caches.open(CONTENT);
  return withRange(request,await ensureFile(entry,content));
 }catch(e){return new Response('Offline content unavailable: '+String(e.message||e),{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});}
}
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const u=new URL(event.request.url);
 if(u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 u.hash='';u.search='';
 if(u.href===scope.href)u.pathname+= 'index.html';
 if(u.href===manifestURL||u.pathname.endsWith('/sw.js'))return;
 event.respondWith(serve(event.request,u));
});
