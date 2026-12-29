/* BAS2 COOP CASE 0.1.1 — archive-owned, UI-free runtime. Do not modify in game projects. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else Object.defineProperty(root,'BAS2Case',{value:api,writable:false,configurable:false});
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const VERSION='0.1.1-coop', PROTOCOL=1, PROD='https://darkru2004.github.io';
const MAX_PACKET=60000, MAX_ACTION=12000, AUTO_LIMIT=150000, MAX_STEPS=50000;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
const fail=m=>{throw new Error(m);};
const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length;
function json(x){
  // JSON is the engine boundary, not a lossy serialization of arbitrary JS.
  const active=new Set();
  function check(v){
    if(v===null||typeof v==='string'||typeof v==='boolean'||(typeof v==='number'&&Number.isFinite(v)))return;
    if(typeof v!=='object'||active.has(v))fail('NON_JSON');
    if(!Array.isArray(v)&&Object.getPrototypeOf(v)!==Object.prototype&&Object.getPrototypeOf(v)!==null)fail('NON_JSON_OBJECT');
    active.add(v);
    if(Array.isArray(v)){for(let i=0;i<v.length;i++){if(!own(v,i))fail('SPARSE_JSON');check(v[i]);}}
    else for(const k of Object.keys(v)){if(['__proto__','constructor','prototype'].includes(k))fail('UNSAFE_KEY');check(v[k]);}
    active.delete(v);
  }
  check(x);return JSON.parse(JSON.stringify(x));
}
function frozen(x){if(x&&typeof x==='object'){Object.values(x).forEach(frozen);Object.freeze(x);}return x;}
const copy=x=>frozen(json(x));
function rng(seed){let s=seed>>>0;return ()=>{s=(s+0x6D2B79F5)>>>0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
const modes=['solo','coop','multiplayer'];
function validateManifest(m){
  if(!obj(m)||m.caseVersion!==VERSION||!/^[a-z0-9][a-z0-9-]{0,59}$/.test(m.id||'')||typeof m.nameKo!=='string'||!m.nameKo.trim()||typeof m.nameEn!=='string'||!m.nameEn.trim()||!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(m.version||'')||m.protocolVersion!==1||!int(m.uiRevision,1,1e9))fail('INVALID_MANIFEST');
  const counts=m.supportedPlayers;
  if(!Array.isArray(counts)||!counts.length||counts.some((x,i)=>!int(x,1,16)||(i&&x<=counts[i-1]))||m.players?.min!==counts[0]||m.players?.max!==counts.at(-1))fail('INVALID_PLAYER_COUNTS');
  if(!Array.isArray(m.modes)||!m.modes.length||new Set(m.modes).size!==m.modes.length||m.modes.some(x=>!modes.includes(x))||!m.modes.includes('coop'))fail('INVALID_MODES');
  if(m.modes.includes('solo')&&!counts.includes(1))fail('SOLO_COUNT');
  if(!counts.some(n=>n>=2))fail('COOP_COUNT');
  if(m.integration!=null)fail('INVALID_INTEGRATION');
  if(m.modes.includes('competitive')&&!counts.some(x=>x>=2))fail('COMPETITIVE_COUNT');
  const league=m.leaguePlayers;
  if(!Array.isArray(league)||new Set(league).size!==league.length||league.some(x=>!counts.includes(x)||!int(x,2,10))||Boolean(league.length)!==m.modes.includes('auto')||(league.length&&!m.modes.includes('competitive')))fail('INVALID_LEAGUE');
  if(typeof m.onlineBots!=='boolean'||(m.modes.includes('multiplayer')?(m.networkVersion!==1||m.networkVariant!=='coop'||!counts.some(n=>n>=2&&(n<=4||m.onlineBots))):m.onlineBots||m.networkVersion!=null||m.networkVariant!=null))fail('INVALID_ONLINE');
  if(m.modes.includes('multiplayer')&&counts.some(n=>n>=3)&&!m.onlineBots)fail('MIXED_ONLINE_REQUIRED');
  return copy(m);
}
const validName=x=>Array.from(String(x??'').replace(/[<>&"'`\x00-\x1f\x7f]/g,'').trim()).slice(0,16).join('');
const image=(v,max)=>typeof v==='string'&&v.length<=max&&/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:null;
function roster(raw,online,auto){
  if(!Array.isArray(raw))fail('INVALID_ROSTER');
  const ids=new Set();
  return raw.map((p,i)=>{
    if(!obj(p)||p.seat!==i||!['human','ai'].includes(p.type))fail('INVALID_SEAT');
    if(p.type==='human'){
      if(p.character!==null&&p.character!==undefined)fail('HUMAN_CHARACTER');
      return {seat:i,type:'human',character:null,profile:{name:validName(p.profile?.name)||('참가자 '+(i+1)),portrait:image(p.profile?.portrait,online?12000:180000)}};
    }
    const c=p.character;
    if(!obj(c)||!/^[a-z0-9][a-z0-9-]{0,63}$/.test(c.id||'')||ids.has(c.id)||!int(c.skill,1,10))fail('INVALID_AI');
    ids.add(c.id);
    const traits={};for(const k of ['aggression','risk','patience','bluff'])traits[k]=int(c.traits?.[k],0,10)?c.traits[k]:5;
    const lines={};for(const [k,v] of Object.entries(c.lines||{}))if(/^[a-zA-Z0-9_-]{1,40}$/.test(k)&&Array.isArray(v))lines[k]=v.filter(x=>typeof x==='string').slice(0,100).map(x=>x.slice(0,1000));
    const expressions={};if(!auto)for(const k of ['neutral','thinking','happy','surprised','defeated']){const v=image(c.expressions?.[k],24*1024*1024);if(v)expressions[k]=v;}
    return {seat:i,type:'ai',character:{id:c.id,name:validName(c.name)||'AI',skill:c.skill,traits,lines,portrait:auto?null:image(c.portrait,24*1024*1024),expressions}};
  });
}
function parseStart(meta,p,local=false){
  if(!obj(p)||typeof p.matchId!=='string'||!p.matchId||p.matchId.length>200||p.gameId!==meta.id||p.gameVersion!==meta.version||!['play','auto','multiplayer'].includes(p.mode)||!int(p.seed,0,0xffffffff))fail('INVALID_START');
  const mode=p.mode,online=mode==='multiplayer',auto=mode==='auto';
  if(!local&&mode!=='play'&&!meta.modes.includes(mode))fail('UNSUPPORTED_MODE');
  const players=roster(p.players,online,auto),n=players.length,humans=players.filter(x=>x.type==='human').map(x=>x.seat);
  if(!meta.supportedPlayers.includes(n))fail('INVALID_PLAYER_COUNT');
  const options=p.options==null?{}:json(p.options);
  if(!obj(options)||bytes(options)>32768)fail('INVALID_OPTIONS');
  if(auto)fail('UNSUPPORTED_MODE');
  if(online&&options.variant!=null&&options.variant!=='coop')fail('INVALID_VARIANT');
  const variant=online?'coop':options.variant??(meta.modes.includes('solo')&&n===1?'solo':'coop');
  if(!['competitive','solo','coop'].includes(variant)||!meta.modes.includes(variant)||(variant==='solo'&&n!==1)||(variant==='competitive'&&n<2))fail('INVALID_VARIANT');
  let seat=humans[0]??0;
  if(auto){if(humans.length||!meta.leaguePlayers.includes(n))fail('INVALID_AUTO_ROSTER');}
  else if(online){
    if(local||!meta.modes.includes('multiplayer')||p.network?.version!==1||p.network.hostSeat!==0||!humans.includes(p.network.seat)||humans.length<2||humans.length>4||humans.some((x,i)=>x!==i)||(humans.length!==n&&!meta.onlineBots))fail('INVALID_ONLINE_ROSTER');
    seat=p.network.seat;if(seat!==0&&p.seed!==0)fail('GUEST_SEED_FORBIDDEN');
  }else if(!humans.length||(!local&&humans.length!==1))fail('INVALID_HUMAN_ROSTER');
  if(!online&&!auto&&!local&&p.network!=null)fail('UNEXPECTED_NETWORK');
  return {matchId:p.matchId,mode,variant,seed:p.seed,players:copy(players),humans:copy(humans),seat,options:copy(options),rematchAllowed:!online&&!auto&&p.rematchAllowed===true,exitAllowed:!online&&!auto&&p.exitAllowed===true,local};
}
function resultBody(raw,n,competition){
  if(!obj(raw))fail('INVALID_RESULT');
  if(competition){
    const a=raw.ranking;
    if(!Array.isArray(a)||a.length!==n||new Set(a.map(x=>x?.seat)).size!==n||a.some(x=>!int(x?.seat,0,n-1)||!int(x?.rank,1,n)||(x.score!==null&&!Number.isFinite(x.score))))fail('INVALID_RANKING');
    const sorted=a.map(x=>x.rank).sort((a,b)=>a-b);
    if(sorted.some(x=>x!==sorted.indexOf(x)+1))fail('INVALID_TIE_RANK');
    return {ranking:a.map(x=>({seat:x.seat,rank:x.rank,score:x.score})).sort((a,b)=>a.seat-b.seat)};
  }
  const r=raw.result;
  if(!r||!['win','lose','draw','completed'].includes(r.outcome)||(r.score!==null&&!Number.isFinite(r.score)))fail('INVALID_COOP_RESULT');
  return {result:{outcome:r.outcome,score:r.score}};
}
function publicPacket(v){
  const q=json(v);if(bytes(q)>MAX_PACKET)fail('SNAPSHOT_TOO_LARGE');
  // Defense in depth: the game's view() is still responsible for hidden information.
  function inspect(x){if(typeof x==='string'&&/^data:(?:image|audio|video)\//i.test(x))fail('BINARY_IN_PACKET');if(x&&typeof x==='object')for(const [k,y] of Object.entries(x)){if(/^(?:seed|rng|rngSeed|rngState|privateState|fullState)$/i.test(k))fail('PRIVATE_KEY_IN_PACKET');inspect(y);}}
  inspect(q);return q;
}
function createController({manifest,engine,ui={},emit=()=>{},clock=()=>Date.now(),schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),limits={}}){
  const meta=validateManifest(manifest);
  for(const k of ['create','actors','view','validateAction','apply','chooseAction','result'])if(typeof engine?.[k]!=='function')fail('MISSING_ENGINE_'+k);
  let ctx=null,state=null,revision=0,phase='idle',startedAt=0,packet=null,resultSent=false,acked=false,job=null,generation=0,remote=null,waiting=false,seq=0,error=null,steps=0,networkOnline=false,peerStatus=new Map(),lastIds=new Map(),visibleSeat=0;
  const stepLimit=limits.maxSteps??MAX_STEPS,autoMs=limits.autoMs??AUTO_LIMIT,aiDelay=limits.aiDelay??800;
  const output=(type,payload)=>{if(!ctx?.local)emit({type,protocolVersion:1,payload});};
  const stop=()=>{if(job!==null){cancel(job);job=null;}generation++;};
  const authority=()=>ctx?.mode!=='multiplayer'||ctx.seat===0;
  const info=()=>ctx?Object.freeze({matchId:ctx.matchId,mode:ctx.mode,variant:ctx.variant,players:ctx.players,seat:visibleSeat,options:ctx.options,local:ctx.local,network:ctx.mode==='multiplayer'?Object.freeze({online:networkOnline}):null,rematchAllowed:ctx.rematchAllowed,exitAllowed:ctx.exitAllowed,phase,revision,acked,waiting,error:error?copy(error):null}):null;
  function report(code,message){error={code,message:String(message).slice(0,150)};try{ui.onError?.(copy(error),info());}catch(e){console.error('BAS2 UI onError',e);}}
  function fatal(code,e){stop();phase='error';const message=e?.message||String(e);report(code,message);if(ctx)output('ERROR',{matchId:ctx.matchId,...error});ui.onStatus?.(info());}
  function later(fn,ms){if(job!==null)return;const token=generation;job=schedule(()=>{job=null;if(token!==generation)return;try{fn();}catch(e){fatal('ENGINE_ERROR',e);}},ms);}
  function getActors(){if(phase==='completed')return [];const a=engine.actors(copy(state));if(!Array.isArray(a)||!a.length||new Set(a).size!==a.length||a.some(x=>!int(x,0,ctx.players.length-1)))fail('INVALID_ACTORS');return a;}
  function viewFor(seat,a=getActors()){
    const projection=json(engine.view(copy(state),seat));
    if(!obj(projection))fail('INVALID_VIEW');
    const legal=typeof engine.legalActions==='function'&&a.includes(seat)?json(engine.legalActions(copy(state),seat)):null;
    if(legal!==null&&!Array.isArray(legal))fail('INVALID_LEGAL_ACTIONS');
    return {revision,actors:[...a],view:projection,legalActions:legal,completion:packet};
  }
  function currentView(){if(!ctx||phase==='idle'||phase==='error')return null;if(!authority())return remote?copy(remote):null;return copy(viewFor(visibleSeat));}
  function notifyUI(){if(ctx?.mode==='auto')return;ui.onStatus?.(info());const v=currentView();if(v)ui.render?.(v,info(),controls);}
  function send(to,data){
    if(ctx.mode!=='multiplayer'||!ctx.humans.includes(to)||to===ctx.seat)fail('INVALID_NET_TARGET');
    const p={matchId:ctx.matchId,to,data:publicPacket(data)};
    if(bytes(p)>MAX_PACKET)fail('NET_PACKET_TOO_LARGE');
    output('NET_SEND',p);
  }
  function publish(to=null){
    if(ctx.mode!=='multiplayer'||!authority()||!state)return;
    const a=getActors();
    for(const seat of ctx.humans)if(seat!==0&&(to===null||to===seat))send(seat,{kind:'snapshot',snapshot:viewFor(seat,a)});
  }
  function complete(){
    const raw=engine.result(copy(state),copy({variant:ctx.variant,players:ctx.players.map(p=>({seat:p.seat,type:p.type}))}));
    if(raw===null)return false;
    if(own(raw,'ranking'))fail('UNEXPECTED_RANKING');
    const body=resultBody(raw,ctx.players.length,false);
    packet=copy({matchId:ctx.matchId,gameId:meta.id,gameVersion:meta.version,status:'completed',durationMs:Math.max(0,Math.round(clock()-startedAt)),...(ctx.mode==='multiplayer'?{endedAt:new Date(clock()).toISOString()}:{}),...body});
    phase='completed';stop();return true;
  }
  function emitResult(){if(packet&&!resultSent){resultSent=true;output('RESULT',packet);}}
  function accept(seat,action,rev){
    if(!authority()||phase!=='running'||rev!==revision||!getActors().includes(seat))return false;
    let a;try{a=json(action);if(bytes(a)>MAX_ACTION)return false;}catch{return false;}
    try{if(engine.validateAction(copy(state),seat,copy(a))!==true)return false;}catch{return false;}
    const next=json(engine.apply(copy(state),seat,copy(a)));
    if(!obj(next))fail('INVALID_NEXT_STATE');if(steps>=stepLimit)fail('ACTION_LIMIT');
    state=next;revision++;steps++;return true;
  }
  function afterChange(){
    if(!complete())getActors();
    publish();emitResult();notifyUI();if(phase==='running')pump();
  }
  function choose(seat,test=false){
    const v=viewFor(seat);
    const random=rng((ctx.seed^Math.imul(revision+1,0x9e3779b9)^Math.imul(seat+1,0x85ebca6b))>>>0);
    const c=ctx.players[seat].character;
    return engine.chooseAction(copy(v),Object.freeze({seat,character:c?copy({id:c.id,name:c.name,skill:c.skill,traits:c.traits}):null,skill:c?.skill??5,random,options:copy(ctx.options),test}));
  }
  function botSeat(){return getActors().find(s=>ctx.players[s].type==='ai');}
  function pump(){
    if(phase!=='running'||!authority())return;
    if(ctx.mode==='auto'){
      later(()=>{
        for(let i=0;i<64&&phase==='running';i++){
          if(clock()-startedAt>autoMs)fail('AUTO_TIMEOUT');
          const seat=botSeat();if(seat===undefined)fail('AUTO_HUMAN_WAIT');
          if(!accept(seat,choose(seat),revision))fail('AI_ILLEGAL_ACTION');
          if(complete()){emitResult();return;}
        }
        if(phase==='running')pump();
      },0);return;
    }
    if(botSeat()===undefined)return;
    later(()=>{const seat=botSeat();if(seat===undefined)return;if(!accept(seat,choose(seat),revision))fail('AI_ILLEGAL_ACTION');afterChange();},aiDelay);
  }
  function start(p,local=false){
    // Managed iframe is one match. Exact duplicate START = no-op, another match = reject.
    if(ctx&&!ctx.local){if(p.matchId===ctx.matchId){return false;}report('ACTIVE_MATCH','새 경기는 아카이브에서 실행해야 합니다.');return false;}
    let next;
    try{next=parseStart(meta,p,local);}catch(e){const id=typeof p?.matchId==='string'?p.matchId:null;if(!local&&id)emit({type:'ERROR',protocolVersion:1,payload:{matchId:id,code:'INVALID_START',message:String(e.message).slice(0,150)}});report('INVALID_START',e.message);return false;}
    stop();ctx=next;state=null;revision=0;packet=null;remote=null;steps=0;startedAt=clock();resultSent=false;acked=false;waiting=false;error=null;seq=0;lastIds.clear();peerStatus.clear();networkOnline=false;visibleSeat=ctx.seat;
    phase=authority()?'running':'syncing';
    try{
      if(authority()){
        // Only creation sees seed. The guest never constructs authoritative state.
        const creation=copy({seed:ctx.seed,mode:ctx.mode,variant:ctx.variant,options:ctx.options,players:ctx.players.map(p=>({seat:p.seat,type:p.type,character:p.character?{id:p.character.id,skill:p.character.skill,traits:p.character.traits}:null}))});
        state=json(engine.create(creation));if(!obj(state))fail('INVALID_STATE');
        if(ctx.mode==='auto'){if(complete())emitResult();else pump();}
        else afterChange();
      }else{notifyUI();send(0,{kind:'sync'});}
    }catch(e){fatal('ENGINE_ERROR',e);}
    return true;
  }
  function submit({seat=visibleSeat,action,revision:rev}={}){
    if(!ctx||phase!=='running'||waiting||!ctx.humans.includes(seat)||(!ctx.local&&seat!==ctx.seat)||rev!==revision)return false;
    try{
      if(!authority()){
        if(!remote?.actors.includes(seat)||!networkOnline)return false;
        const a=publicPacket(action);if(bytes(a)>MAX_ACTION)return false;
        waiting=true;send(0,{kind:'action',id:rev+':'+(++seq),revision:rev,action:a});notifyUI();return true;
      }
      if(!accept(seat,action,rev))return false;
      afterChange();return true;
    }catch(e){fatal('ENGINE_ERROR',e);return false;}
  }
  function receiveNet(p){
    if(ctx.mode!=='multiplayer'||!ctx.humans.includes(p.from)||p.from===ctx.seat||!obj(p.data))return;
    try{
      const d=publicPacket(p.data);
      if(authority()){
        if(d.kind==='sync'){publish(p.from);return;}
        if(d.kind!=='action')return;
        // Server-authenticated sender is the only seat authority. Never trust a seat field in data.
        if(typeof d.id!=='string'||!/^\d{1,15}:\d{1,15}$/.test(d.id)||!d.id.startsWith(revision+':')||lastIds.get(p.from)===d.id||d.revision!==revision){publish(p.from);return;}
        try{if(!accept(p.from,d.action,d.revision)){publish(p.from);return;}lastIds.set(p.from,d.id);afterChange();}catch(e){fatal('ENGINE_ERROR',e);}return;
      }
      if(p.from!==0||d.kind!=='snapshot')return;
      const v=d.snapshot;
      if(!obj(v)||!int(v.revision,0,Number.MAX_SAFE_INTEGER)||!Array.isArray(v.actors)||v.actors.some(s=>!int(s,0,ctx.players.length-1))||!obj(v.view)||(v.legalActions!==null&&!Array.isArray(v.legalActions))||v.revision<revision)return;
      if(packet&&(!v.completion||JSON.stringify(packet)!==JSON.stringify(v.completion)))return;
      if(v.completion){
        const q=v.completion;
        if(q.matchId!==ctx.matchId||q.gameId!==meta.id||q.gameVersion!==meta.version||q.status!=='completed'||!Number.isFinite(q.durationMs)||q.durationMs<0)return;
        if(v.actors.length)return;
        resultBody(q,ctx.players.length,ctx.variant==='competitive');
        if(own(q,'ranking'))return;
        packet=copy(q);phase='completed';
      }else {if(!v.actors.length)return;phase='running';}
      remote=copy(v);revision=v.revision;waiting=false;emitResult();notifyUI();
    }catch(e){report('NET_PACKET_REJECTED',e.message);}
  }
  function receiveStatus(p){
    if(ctx.mode!=='multiplayer')return;
    const before=networkOnline;if(typeof p.online==='boolean')networkOnline=p.online;
    let changed=false;
    for(const item of Array.isArray(p.seats)?p.seats:[]){
      if(!ctx.humans.includes(item?.seat)||typeof item.online!=='boolean')continue;
      const val=item.online&&item.compatible!==false;
      if(peerStatus.get(item.seat)!==val){peerStatus.set(item.seat,val);if(val&&item.seat!==ctx.seat){changed=true;if(authority())publish(item.seat);}}
    }
    if(!authority()&&networkOnline&&(!before||changed)){waiting=false;send(0,{kind:'sync'});}
    if(authority()&&networkOnline&&!before)publish();
    if(!networkOnline)waiting=false;
    notifyUI();
  }
  function receive(m){
    if(!obj(m)||m.protocolVersion!==1||!obj(m.payload))return;
    const p=m.payload;
    if(m.type==='START'){start(p);return;}
    if(!ctx||ctx.local||p.matchId!==ctx.matchId)return;
    if(m.type==='ACK'&&packet&&resultSent){acked=true;notifyUI();}
    else if(m.type==='NET_RECEIVE'&&['running','syncing','completed'].includes(phase))receiveNet(p);
    else if(m.type==='NET_STATUS')try{receiveStatus(p);}catch(e){report('NETWORK_ERROR',e.message);}
    else if(m.type==='NET_ERROR'){waiting=false;report('NETWORK_ERROR',p.message||p.code||'연결 오류');ui.onStatus?.(info());}
  }
  function localStart({seed,players,options={}}={}){
    if(ctx&&!ctx.local)return false;
    const s=seed===undefined?Math.floor(Math.random()*0x100000000):seed;
    return start({matchId:'local-'+clock()+'-'+(++generation),gameId:meta.id,gameVersion:meta.version,mode:'play',seed:s,players,options},true);
  }
  function request(type){if(!ctx||ctx.local||!acked||phase!=='completed'||!(type==='REMATCH'?ctx.rematchAllowed:ctx.exitAllowed))return false;output(type,{matchId:ctx.matchId,gameId:meta.id});return true;}
  const controls=Object.freeze({
    submit,startLocal:localStart,rematch:()=>request('REMATCH'),exit:()=>request('EXIT'),
    inspect:()=>({view:currentView(),context:info()}),
    setLocalSeat(seat){if(!ctx?.local||!ctx.humans.includes(seat))return false;visibleSeat=seat;notifyUI();return true;},
    retryResult(){if(!packet||acked||ctx.local)return false;output('RESULT',packet);return true;},
    // Browser wrapper exposes this only in local archive-owned test harness.
    _testStep(){if(!ctx||phase!=='running'||waiting)return false;const v=currentView();const seat=visibleSeat;if(!ctx.humans.includes(seat)||!v?.actors.includes(seat))return false;
      const random=rng((Math.imul(revision+1,0x9e3779b9)^seat)>>>0);
      const action=engine.chooseAction(v,Object.freeze({seat,character:null,skill:5,random,options:copy(ctx.options),test:true}));
      return submit({seat,action,revision});}
  });
  return Object.freeze({receive,controls,ready:()=>emit({type:'READY',protocolVersion:1,payload:{gameId:meta.id,gameVersion:meta.version,...(meta.modes.includes('multiplayer')?{networkVersion:1}:{})}}),destroy:stop});
}
function attach({engine,ui,standalone}={}){
  if(typeof window==='undefined'||typeof document==='undefined')fail('BROWSER_REQUIRED');
  if(typeof ui?.render!=='function'||typeof standalone!=='function')fail('MISSING_UI_OR_STANDALONE');
  const tag=document.getElementById('ba-case-manifest');if(!tag)fail('CASE_MANIFEST_MISSING');
  const manifest=JSON.parse(tag.textContent);
  let origin=null;
  if(window.parent!==window){try{const p=window.parent.location.origin;if(p===PROD||(/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(p)&&p===location.origin))origin=p;}catch{try{if(new URL(document.referrer).origin===PROD)origin=PROD;}catch{/* other cross-origin previews are standalone */}}}
  const w=window,managed=!!origin;
  let controller;
  const emit=m=>{if(managed)w.parent.postMessage(m,origin);};
  // Engine/UI never get access to the transport. Remove the test helper from UI controls.
  const publicUI={...ui,render:(v,c)=>ui?.render?.(v,c,publicControls)};
  controller=createController({manifest,engine,ui:publicUI,emit});
  const {_testStep,...clean}=controller.controls;
  const publicControls=Object.freeze({...clean,startLocal:(p)=>managed?false:clean.startLocal(p)});
  if(managed){
    w.addEventListener('message',e=>{if(e.source===w.parent&&e.origin===origin)controller.receive(e.data);});
    controller.ready();
  }else standalone(publicControls);
  if(/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(location.origin)&&new URL(location.href).searchParams.get('baCaseTest')==='1'){
      Object.defineProperty(w,'__BAS2_CASE_TEST__',{value:Object.freeze({step:_testStep,inspect:clean.inspect,managed,startLocal:publicControls.startLocal}),configurable:false});
  }
  return publicControls;
}
return Object.freeze({VERSION,PROTOCOL,rng,validateManifest,createController,attach});
});
