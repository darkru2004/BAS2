let installEvent=null,registration=null,applying=false,externalUpdate=false,started=false,offlineReady=false,offlineProgress=null,offlineError='',offlineBytes=0,persisted=null,persistAttempted=false;
async function requestPersistence(){if(!navigator.storage?.persist)return;persistAttempted=true;try{persisted=await navigator.storage.persist();}catch{persisted=false;}showStatus();}
const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
function showStatus(){
 const offline=document.querySelector('#offline-banner');
 if(offline){const disconnected=navigator.onLine===false,preparing=!offlineReady&&!!offlineProgress;offline.hidden=!disconnected&&!preparing&&!(!offlineReady&&offlineError);offline.textContent=disconnected?(offlineReady?'오프라인 · 로컬 게임·리그·기록 사용 가능':'오프라인 · 준비되지 않은 파일은 연결 후 저장해야 합니다.'):offlineError?'오프라인 기기 저장 실패 · 설정에서 재시도':preparing?'오프라인 기기 저장 중 '+Math.floor(100*offlineProgress.done/offlineProgress.total)+'%':'';}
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
 status.textContent=offlineReady?'전체 오프라인 준비 완료 · 게임·박스·캐릭터 기기 저장 ('+Math.round(offlineBytes/1048576)+' MiB)':offlineError?'오프라인 준비 실패: '+offlineError:offlineProgress?'기기 저장 중 '+offlineProgress.done+'/'+offlineProgress.total+' · '+Math.floor(100*offlineProgress.done/offlineProgress.total)+'%':'첫 온라인 접속에서 모든 오프라인 파일을 준비합니다.';
 if(!('serviceWorker'in navigator))status.textContent='이 브라우저에서는 오프라인 실행을 지원하지 않습니다.';
 section.append(status);
 if(navigator.storage?.persist){const keep=document.createElement('button');keep.textContent=persisted?'기기 저장 유지 승인됨':'기기 저장 유지 요청';keep.disabled=persisted===true;keep.onclick=requestPersistence;section.append(keep);if(persisted===false){const warning=document.createElement('p');warning.textContent='브라우저가 저장 유지 요청을 승인하지 않았습니다. 앱 데이터나 캐시 삭제 시 다시 준비해야 합니다.';section.append(warning);}}
 if(offlineError&&navigator.onLine!==false){const retry=document.createElement('button');retry.textContent='오프라인 준비 재시도';retry.onclick=()=>location.reload();section.append(retry);}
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
 window.addEventListener('appinstalled',()=>{installEvent=null;void requestPersistence();showStatus();});
 window.addEventListener('pointerup',()=>{if(!persistAttempted&&persisted!==true)void requestPersistence();},{once:true});
 window.addEventListener('online',showStatus);window.addEventListener('offline',showStatus);
 const btn=document.querySelector('#apply-update');if(btn)btn.onclick=applyUpdate;
 showStatus();
 if(!('serviceWorker'in navigator)||!window.isSecureContext)return;
 const askStatus=()=>navigator.serviceWorker.controller?.postMessage({type:'BAS2_OFFLINE_STATUS'});
 navigator.serviceWorker.addEventListener('message',e=>{const x=e.data;if(x?.type==='BAS2_OFFLINE_PROGRESS'){offlineProgress=x;offlineError='';}else if(x?.type==='BAS2_OFFLINE_ERROR'){offlineError=x.message||'저장 실패';offlineProgress=null;}else if(x?.type==='BAS2_OFFLINE_COMPLETE'){offlineProgress=null;offlineError='';}else if(x?.type==='BAS2_OFFLINE_STATUS'){offlineReady=x.ready===true;offlineBytes=x.totalBytes||0;}else return;showStatus();});
 navigator.storage?.persisted?.().then(x=>{persisted=x;showStatus();}).catch(()=>{});
 let controlled=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(applying){location.reload();return;}
  if(controlled)externalUpdate=true;
  controlled=!!navigator.serviceWorker.controller;askStatus();showStatus();
 });
 const check=()=>{if(navigator.onLine!==false)registration?.update().catch(()=>{});};
 navigator.serviceWorker.register(new URL('../sw.js',import.meta.url),{scope:new URL('../',import.meta.url).href,updateViaCache:'none'}).then(reg=>{
  registration=reg;
  reg.addEventListener('updatefound',()=>{
   const worker=reg.installing;
   worker?.addEventListener('statechange',()=>{if(worker.state==='installed')showStatus();if(worker.state==='redundant'&&!offlineReady&&!offlineError){offlineError='설치 중단 또는 기기 저장 공간 부족';showStatus();}});
  });
  showStatus();
  navigator.serviceWorker.ready.then(()=>{askStatus();showStatus();}).catch(()=>{});
  window.addEventListener('online',()=>{check();askStatus();});
 }).catch(()=>showStatus());
}

