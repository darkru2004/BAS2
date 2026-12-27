// Build commit is substituted in the Pages staging artifact so every deployment has a versioned shell.
// Never cache independent games or external sites. Character art is a separate lazy BAS2 cache.
const PREFIX='bas2-shell-';
const BUILD='__BAS2_BUILD__';
const CACHE=PREFIX+BUILD;
const scope=new URL(self.registration.scope);
const files=[
 './','./index.html','./manifest.webmanifest',
 './src/style.css','./src/app.mjs','./src/pwa.mjs','./src/core.mjs',
 './src/storage.mjs','./src/connection.mjs','./src/network.mjs','./src/network-ui.mjs','./src/online-link.mjs',
 './data/characters.json','./data/games.json','./data/character-art/index.json',
 './data/archive-art/P01-library-background.webp',
 './data/archive-art/P02-characters-background.webp',
 './data/archive-art/P03-league-background.webp',
 './data/archive-art/P04-records-background.webp',
 './data/archive-art/P05-header-backplate.webp',
 './data/archive-art/P06-bottom-nav-backplate.webp',
 './data/archive-art/P07-board-archive-logo.webp',
 './data/archive-art/P08-ba-monogram.webp',
 './data/archive-art/P09-cabinet-interior-backing.webp',
 './data/archive-art/P10-shelf-plank.webp',
 './data/archive-art/P11-cabinet-side-column.webp',
 './data/archive-art/P12-cabinet-crown-molding.webp',
 './data/archive-art/P13-game-box-pedestal.webp',
 './data/archive-art/P14-universal-portrait-frame.webp',
 './data/archive-art/P15-universal-nameplate.webp',
 './data/archive-art/P16-universal-medallion.webp',
 './data/archive-art/P17-universal-content-panel.webp',
 './data/archive-art/P18-universal-modal-frame.webp',
 './data/archive-art/P19-universal-input-field.webp',
 './data/archive-art/P20-primary-button.webp',
 './data/archive-art/P21-secondary-button.webp',
 './data/archive-art/P22-danger-button.webp',
 './data/archive-art/P23-progress-track-empty.webp',
 './data/archive-art/P24-progress-segment-filled.webp',
 './data/archive-art/P25-library.webp',
 './data/archive-art/P26-characters.webp',
 './data/archive-art/P27-league.webp',
 './data/archive-art/P28-records.webp',
 './data/archive-art/P29-settings.webp',
 './data/archive-art/P30-close.webp',
 './data/archive-art/P31-search.webp',
 './data/archive-art/P32-dropdown.webp',
 './data/archive-art/P33-back.webp',
 './data/archive-art/P34-favorite.webp',
 './data/archive-art/P35-fullscreen.webp',
 './data/archive-art/P36-restore-fullscreen.webp',
 './data/archive-art/P37-aggression.webp',
 './data/archive-art/P38-risk.webp',
 './data/archive-art/P39-patience.webp',
 './data/archive-art/P40-bluff.webp',
 './data/archive-art/P41-championship-trophy.webp',
 './data/archive-art/P42-archive-ledger.webp',
 './data/archive-art/P43-checkbox-unchecked.webp',
 './data/archive-art/P44-checkbox-checked.webp',
 './data/archive-art/shelf-row.webp',
 './data/archive-art/texture-01.webp',
 './data/archive-art/texture-02.webp',
 './data/archive-art/texture-03.webp',
 './data/archive-art/texture-04.webp',
 './icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable-512.png','./icons/apple-touch-icon.png'
];
const portraitPath=new URL('./data/character-art/',scope).pathname;
const allowed=new Set(files.map(p=>new URL(p,scope).href));
const home=new URL('./index.html',scope).href;
const root=new URL('./',scope).href;
const catalog=new URL('./data/games.json',scope).href;
async function getArtCacheName(){
 try{
  const shellCache=await caches.open(CACHE);
  const metadata=await shellCache.match(new URL('./data/character-art/index.json',scope).href);
  const index=metadata?await metadata.json():null;
  return PREFIX+'art-v'+(index?.version??1);
 }catch{return PREFIX+'art-v1';}
}

self.addEventListener('install',event=>{
 event.waitUntil((async()=>{const cache=await caches.open(CACHE);const entries=await Promise.all(files.map(async p=>{const canonical=new URL(p,scope),fresh=new URL(canonical);fresh.searchParams.set('v',BUILD);const response=await fetch(new Request(fresh,{cache:'reload'}));if(!response.ok)throw Error('Offline shell fetch failed: '+canonical.pathname);return [canonical.href,response];}));await Promise.all(entries.map(([key,response])=>cache.put(key,response)));})());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{const artCache=await getArtCacheName();for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE&&name!==artCache)await caches.delete(name);await self.clients.claim();})());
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
 async function characterArt(request,url){
 const shellCache=await caches.open(CACHE);const metadata=await shellCache.match(new URL('./data/character-art/index.json',scope).href);
 const index=metadata?await metadata.json():null;const id=url.pathname.slice(portraitPath.length,-5);
 if(!index?.ids?.includes(id))return fetch(request);
 const artCache=await getArtCacheName();
 const cache=await caches.open(artCache);
 const found=await cache.match(url.href);if(found)return found;
 const response=await fetch(request);if(response.ok)await cache.put(url.href,response.clone());
 return response;
}
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
 url.hash='';
 if(event.request.mode==='navigate'){
  url.search='';
  if(url.href!==root&&url.href!==home)return;
 }else{if(url.searchParams.has('v')&&[...url.searchParams.keys()].every(k=>k==='v'))url.search='';if(!allowed.has(url.href)){const name=url.pathname.slice(portraitPath.length);if(url.pathname.startsWith(portraitPath)&&/^[a-z0-9-]+\.json$/.test(name)&&!url.search){event.respondWith(characterArt(event.request,url));}return;}}
 event.respondWith(shell(event.request,url));
});

