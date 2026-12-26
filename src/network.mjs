// S2 room lobby and opaque, seat-addressed game transport. No game rule code.
import {createOnlineRoom,joinOnlineRoom,resumeOnlineRoom} from './online-link.mjs?v=__BAS2_BUILD__';
import {normalizeProfile} from './core.mjs?v=__BAS2_BUILD__';
export const NETWORK_VERSION=1;
export const roomGame=id=>{if(!/^[a-z0-9-]{1,60}$/.test(id))throw Error('온라인 게임 ID 오류');return 's2-'+id;};
export const networkTotals=(g,humans)=>g?.modes.includes('multiplayer')&&g.networkVersion===1?g.supportedPlayers.filter(n=>n>=humans&&(g.onlineBots===true||n===humans)):[];
export const networkCounts=g=>[2,3,4].filter(n=>networkTotals(g,n).length);
export function validOnlineRoster(g,humans,players){
 if(!Array.isArray(players)||!networkTotals(g,humans).includes(players.length))return false;
 const ids=new Set();return players.every((p,i)=>{if(p?.seat!==i)return false;if(i<humans)return p.type==='human'&&p.character===null;
 const c=p.character;if(p.type!=='ai'||!c||typeof c.id!=='string'||!/^[a-z0-9][a-z0-9-]{0,63}$/.test(c.id)||ids.has(c.id)||typeof c.name!=='string'||!Number.isInteger(c.skill)||c.skill<1||c.skill>10)return false;ids.add(c.id);return true;});
}
// The server only carries human seats; bot metadata is small and art is resolved locally.
function onlinePlayers(players,profileFor){return players.map(p=>p.type==='human'?{seat:p.seat,type:'human',character:null,profile:profileFor(p)}:{seat:p.seat,type:'ai',character:{id:p.character.id,name:normalizeProfile({name:p.character.name}).name,skill:p.character.skill,traits:Object.fromEntries(['aggression','risk','patience','bluff'].map(k=>[k,Math.max(0,Math.min(10,Number(p.character.traits?.[k])||0))]))}});}
export const invite=(href,id,code)=>{const u=new URL(href);u.search='';u.hash='library';u.searchParams.set('online',code);u.searchParams.set('game',id);return u.href;};
export function readInvite(href){const u=new URL(href),code=u.searchParams.get('online'),id=u.searchParams.get('game');return /^\d{6}$/.test(code||'')&&/^[a-z0-9-]{1,60}$/.test(id||'')?{id,code}:null;}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export async function openRoom({game,count,code,signal}){return code?joinOnlineRoom({game:roomGame(game.id),code,signal}):createOnlineRoom({game:roomGame(game.id),capacity:count,signal});}
export class NetworkSession {
 constructor(room,game,profile){this.profile=normalizeProfile(profile,{online:true,fallback:'참가자 '+(room.credentials.seat+1)});this.remoteProfiles=new Map();this.room=room;this.game=game;this.credentials=room.credentials;this.approved=new Map();this.listeners=new Set();this.handlers=[];this.peers=new Map();this.match=null;this.closed=false;this.reconnecting=false;this.attach(room);this.helloTimer=setInterval(()=>this.hello(),1000);this.hello();}
 get seat(){return this.credentials.seat;}
 get count(){return this.credentials.capacity;}
 on(fn){this.listeners.add(fn);return()=>this.listeners.delete(fn);}
 emit(type,payload){for(const fn of [...this.listeners])fn(type,payload);}
 get info(){return {seat:this.seat,count:this.count,code:this.credentials.code,online:this.room.ready,locked:this.room.locked,seats:this.room.presence.map(p=>({...p,compatible:p.seat===this.seat||this.approved.get(p.seat)===this.room.getPeer(p.seat)&&!!this.room.getPeer(p.seat)}))};}
 get canStart(){return this.seat===0&&!this.match&&!this.room.locked&&this.room.ready&&this.info.seats.length===this.count&&this.info.seats.every(p=>p.online&&p.compatible);}
 attach(room){this.handlers.splice(0).forEach(f=>f());for(const f of this.peers.values())f();this.peers.clear();this.approved.clear();this.remoteProfiles.clear();this.room=room;
  const watch=(seat,link)=>{this.peers.get(seat)?.();this.approved.delete(seat);this.remoteProfiles.delete(seat);this.peers.set(seat,link.on('message',m=>this.receive(seat,link,m)));this.emit('presence',this.info);this.hello();};
  this.handlers.push(room.on('peer',watch),room.on('peerLost',s=>{this.peers.get(s)?.();this.peers.delete(s);this.approved.delete(s);this.remoteProfiles.delete(s);this.emit('presence',this.info);}),room.on('presence',()=>this.emit('presence',this.info)),room.on('status',()=>{this.emit('presence',this.info);if(!this.closed&&this.match&&this.seat!==0)void this.reconnect();}));
  room.presence.forEach(p=>{const l=room.getPeer(p.seat);if(l)watch(p.seat,l);});
 }
 hello(){if(this.closed||!this.room.ready)return;for(const p of this.room.presence){const l=this.room.getPeer(p.seat);if(l?.ready){try{l.send('s2-hello',{version:this.game.version,networkVersion:NETWORK_VERSION,rosterVersion:1,...(this.match?{}:{profile:this.profile})});}catch{}}}}
 receive(seat,link,m){if(this.closed||this.room.getPeer(seat)!==link)return;const p=m.payload;
  if(m.kind==='s2-hello'){const fresh=this.approved.get(seat)!==link;if(p?.version!==this.game.version||p.networkVersion!==NETWORK_VERSION||(this.game.onlineBots===true&&p.rosterVersion!==1)){this.approved.delete(seat);this.emit('presence',this.info);return;}this.approved.set(seat,link);if(p.profile||!this.remoteProfiles.has(seat))this.remoteProfiles.set(seat,normalizeProfile(p.profile,{online:true,fallback:'참가자 '+(seat+1)}));if(fresh){this.hello();this.emit('presence',this.info);if(this.match&&this.seat===0){link.send('s2-start',{...this.match,seed:0});this.emit('peer-ready',{seat});}}return;}
  if(this.approved.get(seat)!==link)return;
  if(m.kind==='s2-start'&&this.seat!==0&&seat===0&&p?.gameId===this.game.id&&p.gameVersion===this.game.version&&p.mode==='multiplayer'&&typeof p.matchId==='string'&&Number.isInteger(p.seed)&&validOnlineRoster(this.game,this.count,p.players)){if(this.match&&this.match.matchId!==p.matchId)return;if(!this.match){this.match={...p,players:onlinePlayers(p.players,v=>normalizeProfile(v.profile,{online:true,fallback:'참가자 '+(v.seat+1)}))};this.emit('start',this.match);}return;}
  if(m.kind==='s2-game'&&this.match&&p?.matchId===this.match.matchId)this.emit('message',{from:seat,data:p.data});
 }
 async start(match){if(!this.canStart)throw Error('모든 참가자의 접속과 버전을 확인하세요.');if(!validOnlineRoster(this.game,this.count,match.players))throw Error('온라인 참가자 또는 AI 좌석 구성이 올바르지 않습니다.');this.room.lock(Array.from({length:this.count-1},(_,i)=>i+1));for(let i=0;i<100&&!this.room.locked;i++)await sleep(100);if(this.closed||!this.room.locked||!this.info.seats.every(p=>p.online&&p.compatible))throw Error('방 시작 실패');match={...match,players:onlinePlayers(match.players,p=>p.seat===this.seat?this.profile:normalizeProfile(this.remoteProfiles.get(p.seat),{online:true,fallback:'참가자 '+(p.seat+1)}))};this.match=match;for(const p of this.room.presence){const link=this.room.getPeer(p.seat);if(link?.ready)link.send('s2-start',{...match,seed:0});}return match;}
 send(to,data){if(!this.match||!Number.isInteger(to)||this.approved.get(to)!==this.room.getPeer(to)||!this.room.getPeer(to)?.ready)throw Error('상대 연결을 확인하세요.');this.room.getPeer(to).send('s2-game',{matchId:this.match.matchId,data});}
 async reconnect(){if(this.closed||this.reconnecting||this.seat===0)return;this.reconnecting=true;for(let i=0;i<10&&!this.closed;i++){try{const r=await resumeOnlineRoom({credentials:this.credentials,timeout:10000});if(this.closed){r.close();break;}this.attach(r);this.hello();this.emit('presence',this.info);break;}catch{await sleep(2000);}}this.reconnecting=false;}
 close(){if(this.closed)return;this.closed=true;clearInterval(this.helloTimer);this.handlers.splice(0).forEach(f=>f());for(const f of this.peers.values())f();this.peers.clear();try{if(this.seat===0&&this.room.ready)this.room.end();}catch{}this.room.close();this.listeners.clear();}
}
