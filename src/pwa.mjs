let installEvent=null,registration=null,applying=false,externalUpdate=false,started=false;
const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
function showStatus(){
 const offline=document.querySelector('#offline-banner');
 if(offline)offline.hidden=navigator.onLine!==false;
 const banner=document.querySelector('#update-banner');
 if(banner)banner.hidden=!(registration?.waiting||externalUpdate);
 const section=document.querySelector('#pwa-settings');
 if(section)mountPwaSettings(section);
}
export function mountPwaSettings(section){
 if(!section)return;
 section.replaceChildren();
 const heading=document.createElement('h3');heading.textContent='앱 설치 및 오프라인';section.append(heading);
 const p=document.createElement('p');
 p.textContent=standalone()?'BAS2 설치형 앱으로 실행 중입니다.':installEvent?'홈 화면에 BAS2를 설치할 수 있습니다.':'Android Chrome: 메뉴 → 앱 설치 또는 홈 화면에 추가. iPhone/iPad Safari: 공유 → 홈 화면에 추가.';
 section.append(p);
 const status=document.createElement('p');status.className='subheading';
 status.textContent=navigator.serviceWorker?.controller?'본체 오프라인 준비 완료 · 개별 게임은 자동 캐싱하지 않습니다.':'첫 온라인 접속에서 오프라인 파일을 준비합니다.';
 if(!('serviceWorker'in navigator))status.textContent='이 브라우저에서는 오프라인 실행을 지원하지 않습니다.';
 section.append(status);
 if(installEvent&&!standalone()){
  const b=document.createElement('button');b.className='primary';b.textContent='BAS2 설치';b.onclick=async()=>{const ev=installEvent;if(!ev)return;b.disabled=true;try{await ev.prompt();await ev.userChoice;}catch{}finally{installEvent=null;showStatus();}};section.append(b);
 }
 if(registration?.waiting||externalUpdate){
  const b=document.createElement('button');b.textContent='새 버전 적용';b.onclick=applyUpdate;section.append(b);
 }
}
function applyUpdate(){
 if(document.documentElement.dataset.baBusy==='1'){
  const e=document.querySelector('#update-message');if(e)e.textContent='진행 중인 경기를 끝낸 후 업데이트하세요.';
  return;
 }
 if(registration?.waiting){applying=true;registration.waiting.postMessage({type:'BAS2_SKIP_WAITING'});}
 else if(externalUpdate)location.reload();
}
export function initPwa(){
 if(started)return;started=true;
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;showStatus();});
 window.addEventListener('appinstalled',()=>{installEvent=null;showStatus();});
 window.addEventListener('online',showStatus);window.addEventListener('offline',showStatus);
 const btn=document.querySelector('#apply-update');if(btn)btn.onclick=applyUpdate;
 showStatus();
 if(!('serviceWorker'in navigator)||!window.isSecureContext)return;
 let controlled=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(applying){location.reload();return;}
  if(controlled)externalUpdate=true;
  controlled=!!navigator.serviceWorker.controller;showStatus();
 });
 const check=()=>{if(navigator.onLine!==false)registration?.update().catch(()=>{});};
 navigator.serviceWorker.register(new URL('../sw.js',import.meta.url),{scope:new URL('../',import.meta.url).href,updateViaCache:'none'}).then(reg=>{
  registration=reg;
  reg.addEventListener('updatefound',()=>{
   const worker=reg.installing;
   worker?.addEventListener('statechange',()=>{if(worker.state==='installed')showStatus();});
  });
  showStatus();
  navigator.serviceWorker.ready.then(showStatus).catch(()=>{});
  check();
  // Check again when returning from the background, without interrupting a game.
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')check();});
  window.addEventListener('online',check);
  setInterval(check,30*60*1000);
 }).catch(()=>showStatus());
}
