import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {normalizeResult,catalogEntry} from '../../src/core.mjs';
import {build,verifyStatic,requiredChecks} from '../tools/package.mjs';
const require=createRequire(import.meta.url);
const C=require('../runtime.js');
const manifest=JSON.parse(await readFile(new URL('./fixture/game.json',import.meta.url),'utf8'));
const human=i=>({seat:i,type:'human',character:null,profile:{name:'사람'+i,portrait:'data:image/png;base64,YQ=='}});
const ai=i=>({seat:i,type:'ai',character:{id:'bot-'+i,name:'봇'+i,skill:5,traits:{aggression:4,risk:3,patience:6,bluff:5},lines:{start:['테스트 대사']}}});
const p=(mode='play',n=2,h=1,seat=0,seed=44,variant='coop')=>({matchId:'m',gameId:manifest.id,gameVersion:manifest.version,mode,seed:mode==='multiplayer'&&seat!==0?0:seed,players:Array.from({length:n},(_,i)=>i<h?human(i):ai(i)),options:{variant},...(mode==='multiplayer'?{network:{version:1,seat,hostSeat:0}}:{}),exitAllowed:true,rematchAllowed:true});
const msg=(type,payload)=>({type,protocolVersion:1,payload});
const valid={kind:'add',v:1};
function engine(leak=false){
 const stats={created:0,views:0,applies:0,seeds:[]};
 return {stats,create(c){stats.created++;stats.seeds.push(c.seed);return {n:c.players.length,turn:0,score:Array(c.players.length).fill(0),secret:c.seed,variant:c.variant};},
 actors:s=>[s.turn%s.n],
 view(s,seat){stats.views++;return {score:s.score,turn:s.turn,seat,...(leak?{seed:s.secret}:{})};},
 legalActions:()=>[valid,{kind:'add',v:2}],validateAction:(s,seat,a)=>seat===s.turn%s.n&&a?.kind==='add'&&[1,2].includes(a?.v),
 apply(s,seat,a){stats.applies++;return {...s,turn:s.turn+1,score:s.score.map((v,i)=>i===seat?v+a.v:v)};},
 chooseAction(v,{random}){return {kind:'add',v:random()<.5?1:2};},
 result(s){if(s.turn<2*s.n)return null;if(s.variant!=='competitive')return {result:{outcome:'win',score:s.score.reduce((a,b)=>a+b,0)}};const sorted=[...s.score].sort((a,b)=>b-a);return {ranking:s.score.map((score,seat)=>({seat,rank:sorted.indexOf(score)+1,score}))};}};
}
function fixture(e=engine(),limits={}){
 const q=[],messages=[],rendered=[],status=[],errors=[];let id=0,now=0;
 const ctl=C.createController({manifest,engine:e,emit:m=>messages.push(m),clock:()=>now,schedule:(fn,ms)=>{const item={id:++id,fn,ms};q.push(item);return item.id;},cancel:i=>{const at=q.findIndex(x=>x.id===i);if(at>=0)q.splice(at,1);},ui:{render:(v,c)=>rendered.push({v,c}),onStatus:c=>status.push(c),onError:e=>errors.push(e)},limits});
 return {ctl,e,q,messages,rendered,status,errors,start:x=>ctl.receive(msg('START',x)),get:()=>ctl.controls.inspect(),tick(){if(q.length){const item=q.shift();now+=item.ms;item.fn();return true;}return false;},flush(){for(let i=0;i<1000&&this.tick();i++);},received(type,p){ctl.receive(msg(type,p));},send(){return messages.splice(0);}};
}
const result=f=>f.messages.filter(x=>x.type==='RESULT');
test('manifest and existing BAS2 catalog contract agree',()=>{
 assert.equal(C.validateManifest(manifest).caseVersion,'0.1.1-coop');
 assert(catalogEntry({...manifest,entry:'https://darkru2004.github.io/BAG1/fixture/index.html',cover:'https://darkru2004.github.io/BAG1/fixture/cover.png'},'https://darkru2004.github.io/BAS2/'));
 for(const patch of [{caseVersion:'0.0.1'},{supportedPlayers:[1,2,4] ,players:{min:1,max:3}},{onlineBots:false},{networkVersion:2},{leaguePlayers:[2]},{networkVariant:'competitive'},{modes:['coop','auto','multiplayer']},{modes:['competitive','multiplayer']}])assert.throws(()=>C.validateManifest({...manifest,...patch}));
});
test('auto and competitive START are rejected; cooperative online requires matching variant',()=>{
 for(const x of [p('auto',2,0),p('play',2,1,0,44,'competitive'),p('multiplayer',2,2,0,44,'competitive'),p('multiplayer',1,1),{...p('multiplayer',2,2,1),seed:1}]){
  const f=fixture();f.start(x);assert.equal(f.e.stats.created,0);assert.equal(result(f).length,0);assert(f.messages.some(m=>m.type==='ERROR'));
 }
});
test('play human movement + AI, profile/lines, duplicate start, stale input, ACK-gated controls',()=>{
 const f=fixture();f.start(p());
 assert.equal(f.get().context.players[1].character.lines.start[0],'테스트 대사');
 assert.equal(f.get().context.players[0].profile.name,'사람0');assert.equal(f.get().context.players[1].character.skill,5);
 assert.equal(f.ctl.controls.submit({action:valid,revision:1}),false);
 assert.equal(f.ctl.controls.submit({seat:1,action:valid,revision:0}),false);
 assert.equal(f.ctl.controls.submit({action:{kind:'add',v:99},revision:0}),false);
 assert.equal(f.ctl.controls.rematch(),false);
 assert.equal(f.ctl.controls.submit({action:valid,revision:0}),true);
 f.start({...p(),matchId:'other'});assert.equal(f.e.stats.created,1);
 f.flush();assert.equal(f.ctl.controls.submit({action:valid,revision:2}),true);f.flush();
 assert.equal(result(f).length,1);assert.equal(f.ctl.controls.exit(),false);
 f.received('ACK',{matchId:'m'});assert.equal(f.ctl.controls.rematch(),true);assert.equal(f.messages.at(-1).type,'REMATCH');
});
test('solo/coop use actual BAS2 noncompetitive schema; standalone independent',()=>{
 for(const [n,variant] of [[1,'solo'],[3,'coop']]){
  const f=fixture();f.start(p('play',n,1,0,44,variant));
  f.ctl.controls.submit({action:valid,revision:0});f.flush();f.ctl.controls.submit({action:valid,revision:n});f.flush();
  assert.equal(result(f).length,1);assert.equal(normalizeResult(result(f)[0].payload,{id:'m',gameId:manifest.id,gameVersion:manifest.version,players:p('play',n).players,competition:false}).result.outcome,'win');
 }
 const f=fixture();assert(f.ctl.controls.startLocal({seed:1,players:[human(0)],options:{variant:'solo'}}));f.ctl.controls.submit({action:valid,revision:0});f.ctl.controls.submit({action:valid,revision:1});assert.equal(f.messages.length,0);assert.equal(f.get().context.phase,'completed');assert(f.ctl.controls.startLocal({players:[human(0)],options:{variant:'solo'}}));
});
test('invalid START, invalid result, AI failure, bounded auto reject rather than fake success',()=>{
 for(const bad of [{seed:-1},{gameVersion:'9'},{players:[human(1),ai(0)]},{mode:'auto'},{players:Array.from({length:5},(_,i)=>ai(i))}]){
   const f=fixture();f.start({...p(),...bad});assert.equal(f.e.stats.created,0);assert.equal(result(f).length,0);
 }
 for(const [e,l] of [[{...engine(),result:()=>({ranking:[{seat:0,rank:1,score:2}]})},{}],[{...engine(),chooseAction:()=>({kind:'bogus'})},{}],[engine(),{maxSteps:1}]]){
  const f=fixture(e,l);f.start(p('play',2,1));f.ctl.controls.submit({action:valid,revision:0});f.flush();assert.equal(result(f).length,0);assert(f.messages.some(x=>x.type==='ERROR'));
 }
});
function net(n,h){
 const a=Array.from({length:h},()=>fixture());const delivered=[],res=[];
 function relay(){let busy=true,k=0;while(busy&&k++<1000){busy=false;for(let i=0;i<h;i++)for(const m of a[i].send()){
   if(m.type==='NET_SEND'){busy=true;assert(m.payload.to<h&&m.payload.to!==i);assert(!JSON.stringify(m.payload.data).includes('secret'));assert(!JSON.stringify(m.payload.data).includes('data:image/'));delivered.push([i,m.payload]);a[m.payload.to].received('NET_RECEIVE',{matchId:'m',from:i,data:m.payload.data});}
   if(m.type==='RESULT')res.push([i,m.payload]);
 }}if(k>=1000)throw Error('relay loop');}
 for(let i=0;i<h;i++)a[i].start(p('multiplayer',n,h,i));relay();
 const status=(offline=-1)=>a.forEach((f,i)=>f.received('NET_STATUS',{matchId:'m',online:i!==offline,seat:i,seats:Array.from({length:h},(_,seat)=>({seat,online:seat!==offline,compatible:seat!==offline}))}));
 status();relay();return {a,delivered,res,relay,status};
}
test('all BAS2 lobby permutations: seat projections, host-only create/AI, full result, reconnect',()=>{
 for(const n of [2,3,4])for(let h=2;h<=n;h++){
  const {a,delivered,res,relay,status}=net(n,h);assert.equal(a[0].e.stats.created,1);assert(a.slice(1).every(f=>f.e.stats.created===0));
  assert(a.every((f,i)=>f.get().view.view.seat===i));
  const before=delivered.length;
  status(1);relay();status();relay();assert(delivered.slice(before).some(([from,m])=>from===0&&m.to===1));
  a[0].received('NET_RECEIVE',{matchId:'m',from:h,data:{kind:'action',id:'0:1',revision:0,action:valid}});assert.equal(a[0].get().context.revision,0);
  let turns=0;while(a[0].get().context.phase!=='completed'&&turns++<100){
    const seat=a[0].get().view.actors[0];if(seat<h){const f=a[seat];assert(f.ctl.controls.submit({action:valid,revision:f.get().context.revision}));relay();}
    else {a[0].flush();relay();}
  }
  assert(turns<100);assert.equal(res.length,h);assert(a.every(f=>f.get().context.phase==='completed'));assert(res.every(x=>JSON.stringify(x[1])===JSON.stringify(res[0][1])));
  for(const [seat,packet] of res){assert(!('ranking' in packet));assert.equal(normalizeResult(packet,{id:'m',gameId:manifest.id,gameVersion:manifest.version,players:p('multiplayer',n,h,seat).players,competition:false,mode:'multiplayer'}).result.outcome,'win');a[seat].received('ACK',{matchId:'m'});assert(a[seat].get().context.acked);}
  assert(a.slice(1).every(f=>f.e.stats.applies===0));
 }
});
test('online stale/replayed and spoofed action, no private state sent',()=>{
 const {a,delivered,relay}=net(3,2),host=a[0],guest=a[1];
 host.ctl.controls.submit({action:valid,revision:0});relay();
 assert(guest.ctl.controls.submit({action:valid,revision:1}));relay();
 const packet=delivered.find(([from,m])=>from===1&&m.data.kind==='action')[1].data;
 host.received('NET_RECEIVE',{matchId:'m',from:1,data:packet});assert.equal(host.get().context.revision,2);
 host.received('NET_RECEIVE',{matchId:'wrong',from:1,data:{...packet,revision:2,id:'2:2'}});assert.equal(host.get().context.revision,2);
 const f=fixture(engine(true));f.start(p('multiplayer',2,2,0));assert(f.messages.some(m=>m.type==='ERROR'));assert(!f.messages.some(m=>m.type==='NET_SEND'));
});
test('canonical build pins bytes and refuses edited runtime or manifest',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'ba-case-'));
 try{
  const id=await build(new URL('./fixture',import.meta.url).pathname,dir,{fixture:true});
  assert.equal(id.caseVersion,C.VERSION);assert(requiredChecks(id).includes('online:4:2'));
  const path=join(dir,'index.html'),s=await readFile(path,'utf8');
  await writeFile(path,s.replace('const VERSION=','const VERSION ='));await assert.rejects(verifyStatic(dir,{fixture:true}),/바이트/);
  await writeFile(path,s);const m=join(dir,'game.json');await writeFile(m,JSON.stringify({...manifest,version:'2.0.0'}));await assert.rejects(verifyStatic(dir,{fixture:true}),/매니페스트/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('guest rejects competitive completion; receives only team outcome from authenticated host',()=>{
 const {a,relay}=net(2,2),guest=a[1];
 const completion={matchId:'m',gameId:manifest.id,gameVersion:manifest.version,status:'completed',durationMs:1,ranking:[{seat:0,rank:1,score:2},{seat:1,rank:2,score:1}]};
 guest.received('NET_RECEIVE',{matchId:'m',from:0,data:{kind:'snapshot',snapshot:{revision:1,actors:[],view:{seat:1},legalActions:null,completion}}});
 assert.notEqual(guest.get().context.phase,'completed');assert.equal(result(guest).length,0);
});
test('cooperative terminal outcomes are passed through unchanged for all seats',()=>{
 for(const outcome of ['win','lose','draw','completed']){
  const f=fixture({...engine(),result:()=>({result:{outcome,score:null}})});f.start(p('play',2,1));
  assert.equal(result(f)[0].payload.result.outcome,outcome);assert.equal(result(f)[0].payload.result.score,null);
 }
});

test('visible default pacing: each bot gets a separate 800ms scheduled action and render',()=>{
 const f=fixture();f.start(p('play',4,1));
 assert(f.ctl.controls.submit({action:valid,revision:0}));
 for(let seat=1;seat<4;seat++){
  assert.equal(f.get().view.actors[0],seat);
  assert.equal(f.q.length,1);assert.equal(f.q[0].ms,800);
  assert.equal(f.rendered.at(-1).v.revision,seat);
  assert.equal(f.ctl.controls.submit({action:valid,revision:seat}),false);
  assert(f.tick());assert.equal(f.get().context.revision,seat+1);
 }
 assert.equal(f.get().view.actors[0],0);assert.equal(f.q.length,0);
 assert.equal(f.rendered.at(-1).v.revision,4);
});
test('rule-engine starting actor is preserved, including AI-first and later human turns',()=>{
 for(const seed of [0,1,2,3]){
  const e=engine(),create=e.create;
  e.create=c=>({...create(c),turn:c.seed% c.players.length});
  const f=fixture(e);f.start(p('play',4,1,0,seed));
  assert.equal(f.get().view.actors[0],seed);
  if(seed!==0){assert.equal(f.q[0].ms,800);f.flush();}
  assert.equal(f.get().view.actors[0],0);
 }
});

test('mixed online makes every bot revision visible to host and guest at 800ms intervals',()=>{
 const {a,relay}=net(4,2);
 for(let seat=0;seat<2;seat++){
  assert(a[seat].ctl.controls.submit({action:valid,revision:seat}));relay();
 }
 for(let seat=2;seat<4;seat++){
  assert.equal(a[0].q[0].ms,800);assert(a[0].tick());relay();
  assert(a.every(f=>f.get().context.revision===seat+1));
  assert(a.every(f=>f.rendered.at(-1).v.revision===seat+1));
 }
 assert(a.every(f=>f.get().view.actors[0]===0));
});
