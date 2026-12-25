import {openRoom,NetworkSession,networkCounts,invite} from './network.mjs?v=__BAS2_BUILD__';
const probe={id:'connection-test',nameKo:'네트워크 연결 테스트',version:'1',modes:['multiplayer'],networkVersion:1,supportedPlayers:[2]};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export {probe};
export function openLobby({game=probe,code='',modal,showModal,onStart,makeStart,toast,profile}){
 const counts=networkCounts(game),ctrl=new AbortController();let session,off,transferred=false,busy=false,started=false;
 const close=()=>{if(transferred)return;ctrl.abort();off?.();session?.close();};modal.addEventListener('close',close,{once:true});
 showModal(game.nameKo+' · 온라인','<div class="form" id="net-lobby"><label>접속 인원<select id="net-count">'+counts.map(n=>'<option>'+n+'</option>').join('')+'</select></label><button class="primary" id="net-create">방 만들기</button><label>방 번호<input id="net-code" inputmode="numeric" maxlength="6" value="'+esc(code)+'" placeholder="6자리 번호"></label><button id="net-join">방 참가</button><p id="net-status" class="muted"></p></div>');
 const $=s=>modal.querySelector(s),status=s=>{const el=$('#net-status');if(el)el.textContent=s;};
 const transfer=m=>{if(transferred||ctrl.signal.aborted)return;transferred=true;off?.();modal.addEventListener('close',()=>onStart(session,m),{once:true});modal.close();};
 const render=()=>{if(!session||ctrl.signal.aborted)return;const info=session.info;$('#net-seats').innerHTML=info.seats.map(p=>'<p>좌석 '+(p.seat+1)+' · '+(p.seat===session.seat?'나':!p.online?'대기/연결 끊김':p.compatible?'준비 완료':'버전 확인 중')+'</p>').join('');if($('#net-start'))$('#net-start').disabled=started||!session.canStart;status(info.online?'연결됨':'서버 연결 끊김');};
 async function connect(join){if(busy)return;busy=true;$('#net-create').disabled=$('#net-join').disabled=true;status('서버 연결 중…');try{const code=join?$('#net-code').value.trim():undefined;if(join&&!/^\d{6}$/.test(code))throw Error('6자리 방 번호를 입력하세요.');const room=await openRoom({game,count:Number($('#net-count').value),code,signal:ctrl.signal});if(ctrl.signal.aborted){room.close();return;}if(!counts.includes(room.capacity)){room.close();throw Error('지원하지 않는 인원입니다.');}session=new NetworkSession(room,game,profile);
 $('#net-lobby').innerHTML='<p>방 번호</p><h1>'+esc(room.code)+'</h1><button id="net-copy">초대 링크 복사</button><div id="net-seats"></div>'+(room.seat===0?'<button class="primary" id="net-start" disabled>시작</button>':'<p>방장이 시작할 때까지 기다려 주세요.</p>')+'<p class="muted" id="net-status"></p>';
 $('#net-copy').onclick=async()=>{try{await navigator.clipboard.writeText(invite(location.href,game.id,room.code));toast('초대 링크 복사 완료');}catch{toast('방 번호 '+room.code);}};
 off=session.on((type,m)=>{if(type==='start')transfer(m);else if(type==='presence')render();});
 if($('#net-start'))$('#net-start').onclick=async()=>{started=true;render();try{const m=await session.start(makeStart(session,game));transfer(m);}catch(e){started=false;render();status(e.message);}};
 render();
 }catch(e){if(!ctrl.signal.aborted){status(e.message);$('#net-create').disabled=$('#net-join').disabled=false;}}finally{busy=false;}}
 $('#net-create').onclick=()=>connect(false);$('#net-join').onclick=()=>connect(true);
}
