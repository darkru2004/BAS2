import {PROTOCOL,startPayload,normalizeResult,gameFrameURL} from './core.mjs?v=__BAS2_BUILD__';

export function connectGame({match,container,onStatus=()=>{},onResult,onSaved,onRematch,auto=false,signal}){
 const origin=new URL(match.entry,location.href).origin;
 const frame=document.createElement('iframe');frame.title=match.gameName;frame.allow='autoplay; fullscreen';if(auto)frame.className='hidden-runner';frame.referrerPolicy='strict-origin-when-cross-origin';
 let timer,settled=false,started=false,saving=false,saved=false,normalized=null,retryTimer;
 return new Promise((resolve,reject)=>{
  const post=(type,payload)=>frame.contentWindow?.postMessage({type,protocolVersion:PROTOCOL,payload},origin);
  const clear=()=>{clearTimeout(timer);clearTimeout(retryTimer);window.removeEventListener('message',receive);signal?.removeEventListener('abort',abort);frame.remove();};
  const finish=(e,result)=>{if(settled)return;settled=true;clear();if(e)reject(e);else resolve(result);};
  const abort=()=>{if(saved)finish(null,normalized);else finish(Error('경기를 중단했습니다. 저장된 진행은 다시 시작할 수 있습니다.'));};
  function readyTimeout(){clearTimeout(timer);timer=setTimeout(()=>finish(Error('게임 준비 신호가 오지 않습니다. 등록 및 연결 규격을 확인하세요.')),15000);}
  function receive(event){
   if(settled||event.source!==frame.contentWindow||event.origin!==origin)return;
   const m=event.data;if(!m||m.protocolVersion!==PROTOCOL||typeof m.type!=='string')return;const p=m.payload;
   if(m.type==='READY'){
    if(p?.gameId!==match.gameId||p.gameVersion!==match.gameVersion){finish(Error('등록된 게임 또는 버전과 다릅니다.'));return;}
    post('START',{...startPayload(match),rematchAllowed:!auto&&typeof onRematch==='function',exitAllowed:!auto});if(started)return;started=true;clearTimeout(timer);onStatus(auto?'AI 경기 진행 중':'경기 진행 중');if(auto)timer=setTimeout(()=>finish(Error('자동 경기가 시간 제한 내 종료되지 않았습니다.')),180000);return;
   }
   if(!started||p?.matchId!==match.id)return;
   if(m.type==='ERROR'){finish(Error(typeof p.message==='string'?p.message.slice(0,150):'게임에서 오류가 발생했습니다.'));return;}
   // Only a persisted match can request a new archive-owned match or exit.
   if(m.type==='REMATCH'||m.type==='EXIT'){
    if(!saved||auto||p?.gameId!==match.gameId)return;
    if(m.type==='REMATCH'){if(typeof onRematch!=='function')return;onRematch(normalized);}
    finish(null,normalized);return;
   }
   if(m.type!=='RESULT')return;
   try{const result=normalizeResult(p,match);if(normalized&&JSON.stringify(normalized)!==JSON.stringify(result))throw Error('동일 경기의 결과가 변경되었습니다.');normalized=result;}catch(e){finish(e);return;}
   if(saving)return;saving=true;clearTimeout(timer);onStatus('결과 저장 중');
   Promise.resolve().then(()=>onResult(normalized)).then(()=>{
    if(settled)return;
    saved=true;
    post('ACK',{matchId:match.id});
    if(auto){onStatus('저장 완료');retryTimer=setTimeout(()=>finish(null,normalized),100);}
    else{onStatus('저장 완료 · 결과 확인 후 나가기');onSaved?.(normalized);}
   }).catch(e=>{saving=false;finish(e);});
  }
  if(signal?.aborted){finish(Error('경기 시작이 취소되었습니다.'));return;}
  window.addEventListener('message',receive);signal?.addEventListener('abort',abort,{once:true});frame.src=gameFrameURL(match.entry,match.uiRevision,match.gameVersion);readyTimeout();container.append(frame);onStatus('게임 연결 중');
 });
}
