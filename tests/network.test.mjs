import test from 'node:test';
import assert from 'node:assert/strict';
import {NetworkSession,networkCounts,networkTotals,validOnlineRoster,roomGame,invite,readInvite} from '../src/network.mjs';
const game={id:'sample',version:'1',modes:['multiplayer'],networkVersion:1,supportedPlayers:[2,4,5]};
test('version opt-in, S2 namespace, invite',()=>{
 assert.deepEqual(networkCounts(game),[2,4]);assert.deepEqual(networkCounts({...game,networkVersion:0}),[]);assert.equal(roomGame('sample'),'s2-sample');assert.deepEqual(readInvite(invite('https://example.com/BAS2/',game.id,'123456')),{id:'sample',code:'123456'});
});
function pair(){
 const events=()=>{const map=new Map();return {on(k,f){if(!map.has(k))map.set(k,new Set());map.get(k).add(f);return()=>map.get(k).delete(f)},emit(k,...a){for(const f of map.get(k)||[])f(...a)}}};
 const presence=[0,1].map(seat=>({seat,online:true,reserved:true}));
 const rooms=[0,1].map(seat=>({...events(),credentials:{seat,capacity:2,code:'123456'},ready:true,locked:false,presence,close(){this.ready=false},end(){},lock(){rooms.forEach(r=>{r.locked=true;r.emit('presence')})}}));
 const links=[0,1].map(()=>({...events(),ready:true}));
 links.forEach((l,i)=>l.send=(kind,payload)=>queueMicrotask(()=>links[1-i].emit('message',{kind,payload})));
 rooms.forEach((r,i)=>r.getPeer=seat=>seat===1-i?links[i]:null);
 return rooms;
}
test('host-only start and bidirectional seat-authenticated relay',async()=>{
 const [a,b]=pair(),h=new NetworkSession(a,game,{name:'방장'}),g=new NetworkSession(b,game,{name:'손님'}),flush=()=>new Promise(r=>setTimeout(r,0));
 try{await flush();assert.equal(h.canStart,true);assert.equal(g.canStart,false);const match={matchId:'m',gameId:'sample',gameVersion:'1',mode:'multiplayer',seed:2,players:[0,1].map(seat=>({seat,type:'human',character:null}))};
 await h.start(match);await flush();assert.equal(g.match.matchId,'m');assert.deepEqual(g.match.players.map(p=>p.profile.name),['방장','손님']);const got=[];g.on((k,p)=>{if(k==='message')got.push(p)});h.on((k,p)=>{if(k==='message')got.push(p)});h.send(1,{x:1});g.send(0,{x:2});await flush();assert.deepEqual(got,[{from:0,data:{x:1}},{from:1,data:{x:2}}]);assert.throws(()=>g.send(1,{}));}finally{h.close();g.close();}
});
test('incompatible version cannot start',async()=>{const [a,b]=pair(),h=new NetworkSession(a,game),g=new NetworkSession(b,{...game,version:'2'});try{await new Promise(r=>setTimeout(r,0));assert.equal(h.canStart,false);}finally{h.close();g.close();}});

test('mixed roster: two humans, two AI, only human connections',async()=>{
 const mixed={...game,onlineBots:true},[a,b]=pair(),h=new NetworkSession(a,mixed,{name:'방장'}),g=new NetworkSession(b,mixed,{name:'손님'}),flush=()=>new Promise(r=>setTimeout(r,0));
 const players=[0,1].map(seat=>({seat,type:'human',character:null})).concat([2,3].map(seat=>({seat,type:'ai',character:{id:'bot-'+seat,name:'봇 '+seat,skill:7,traits:{risk:6},portrait:'large-art-not-relayed'}})));
 assert.deepEqual(networkCounts(mixed),[2,3,4]);assert.deepEqual(networkTotals(mixed,2),[2,4,5]);assert.equal(validOnlineRoster(game,2,players),false);assert.equal(validOnlineRoster(mixed,2,players),true);
 try{await flush();await h.start({matchId:'mixed',gameId:'sample',gameVersion:'1',mode:'multiplayer',seed:42,players});await flush();assert.deepEqual(g.match.players.map(p=>p.type),['human','human','ai','ai']);assert.equal(g.match.seed,0);assert.equal(h.match.seed,42);assert.equal(g.match.players[2].character.id,'bot-2');assert.equal(g.match.players[2].character.portrait,undefined);assert.throws(()=>h.send(2,{}));}finally{h.close();g.close();}
});
test('cooperative room supports two to four humans and six total with optional AI',()=>{
 const g={...game,modes:['coop','multiplayer'],networkVariant:'coop',onlineBots:true,supportedPlayers:[2,3,4,5,6]};
 assert.deepEqual(networkCounts(g),[2,3,4]);assert.deepEqual(networkTotals(g,4),[4,5,6]);
 const roster=[...Array.from({length:4},(_,seat)=>({seat,type:'human',character:null})),...Array.from({length:2},(_,i)=>({seat:4+i,type:'ai',character:{id:'bot-'+i,name:'AI',skill:i+1}}))];
 assert(validOnlineRoster(g,4,roster));assert(!validOnlineRoster(g,3,roster));
});
