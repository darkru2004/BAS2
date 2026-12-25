// Build commit is substituted in the Pages staging artifact so every deployment has a versioned shell.
// Never pre-cache or runtime-cache independent games, external sites, or S1 assets.
const PREFIX='bas2-shell-';
const CACHE=PREFIX+'__BAS2_BUILD__';
const scope=new URL(self.registration.scope);
const files=[
 './','./index.html','./manifest.webmanifest',
 './src/style.css','./src/app.mjs','./src/pwa.mjs','./src/core.mjs',
 './src/storage.mjs','./src/connection.mjs','./src/image-import.mjs',
 './data/characters.json','./data/games.json',
 './icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable-512.png','./icons/apple-touch-icon.png'
];
const allowed=new Set(files.map(p=>new URL(p,scope).href));
const home=new URL('./index.html',scope).href;
const root=new URL('./',scope).href;
const catalog=new URL('./data/games.json',scope).href;

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{const cache=await caches.open(CACHE);await cache.addAll(files.map(p=>new Request(new URL(p,scope),{cache:'reload'})));})());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);await self.clients.claim();})());
});
self.addEventListener('message',event=>{
 if(event.data?.type==='BAS2_SKIP_WAITING')self.skipWaiting();
});
async function shell(request,url){
 const cache=await caches.open(CACHE);
 if(request.mode==='navigate'){
  // Only the archive root or index is a navigation-fallback target.
  const cached=await cache.match(home)||await cache.match(root);
  return cached||fetch(request);
 }
 if(url.href===catalog){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
  try{
   const response=await fetch(request,{cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Error('catalog unavailable');
   // Verify the shape before overwriting a usable offline catalog.
   const data=await response.clone().json();
   if(!Array.isArray(data?.games))throw Error('invalid catalog');
   await cache.put(catalog,response.clone());
   return response;
  }catch(error){const old=await cache.match(catalog);if(old)return old;throw error;}
  finally{clearTimeout(timer);}
 }
 return (await cache.match(url.href))||fetch(request);
}
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 url.hash='';
 if(event.request.mode==='navigate'){
  url.search='';
  if(url.href!==root&&url.href!==home)return;
 }else if(!allowed.has(url.href))return;
 event.respondWith(shell(event.request,url));
});
