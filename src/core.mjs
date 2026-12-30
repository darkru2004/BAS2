export const HUMAN='@human';
export const PROTOCOL=1;
export const TRAITS=[['aggression','공격성'],['risk','모험성'],['patience','인내심'],['bluff','심리전']];
export const uid=()=>globalThis.crypto?.randomUUID?.()||'m-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export function rng(seed){let state=seed>>>0;return ()=>{state=(state+0x6D2B79F5)>>>0;let t=Math.imul(state^(state>>>15),1|state);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
export function shuffle(xs,rand){const a=xs.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
const isId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(v);
const validInt=(x,l,h)=>Number.isInteger(x)&&x>=l&&x<=h;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export function validImage(x){return typeof x==='string'&&x.length<=24*1024*1024&&/^data:image\/(?:webp|png|jpeg|gif);base64,[A-Za-z0-9+/=]+$/.test(x);}
// Human profiles are independent of AI character identity and skill.
export function normalizeProfile(p,{online=false,fallback='나'}={}){
 const clean=v=>Array.from(String(v??'').replace(/[<>&"'`\u0000-\u001f\u007f]/g,'').trim()).slice(0,16).join('');
 const image=(v,max)=>typeof v==='string'&&v.length<=max&&/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:null;
 const name=clean(p?.name)||clean(fallback)||'나';
 return {name,portrait:image(online?(p?.onlinePortrait??p?.portrait):p?.portrait,online?12000:180000)};
}
export function gameFrameURL(entry,uiRevision,gameVersion){const u=new URL(entry);if(typeof gameVersion==='string'&&gameVersion)u.searchParams.set('v',gameVersion);if(Number.isInteger(uiRevision)&&uiRevision>0)u.searchParams.set('ui',String(uiRevision));return u.href;}
export function validateCharacters(data){const ids=new Set();return (data?.characters||[]).filter(c=>{if(!isId(c.id)||ids.has(c.id)||typeof c.name!=='string'||!validInt(c.skill,1,10)||!TRAITS.every(([k])=>validInt(c.traits?.[k],0,10)))return false;ids.add(c.id);return true;});}
// Optional bounded game-owned settings. Only declared enum values cross START.
export function gameOptionSpecs(g){
 if(!Array.isArray(g?.gameOptions))return [];
 const ids=new Set();
 return g.gameOptions.slice(0,6).filter(o=>{
  if(!o||!/^[-a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(o.id)||['variant','__proto__','constructor','prototype'].includes(o.id)||ids.has(o.id)||typeof o.label!=='string'||o.label.length>80||!Array.isArray(o.choices)||!o.choices.length||o.choices.length>12)return false;
  if(o.choices.some(c=>!c||typeof c.value!=='string'||c.value.length>40||typeof c.label!=='string'||c.label.length>80)||new Set(o.choices.map(c=>c.value)).size!==o.choices.length||!o.choices.some(c=>c.value===o.default))return false;
  ids.add(o.id);return true;
 });
}
export function gameOptionValues(g,values={}){
 return Object.fromEntries(gameOptionSpecs(g).map(o=>[o.id,o.choices.some(c=>c.value===values?.[o.id])?values[o.id]:o.default]));
}
export function catalogEntry(g,base){
 if(!obj(g)||!isId(g.id)||typeof g.nameKo!=='string'||!g.nameKo.trim()||typeof g.version!=='string'||g.protocolVersion!==1||!Array.isArray(g.modes)||!validInt(g.players?.min,1,16)||!validInt(g.players?.max,g.players.min,16))return null;
 if(g.networkVariant!=null&&(!['coop','competitive'].includes(g.networkVariant)||!g.modes.includes(g.networkVariant)||!g.modes.includes('multiplayer')||g.networkVersion!==1))return null;
 if(g.gameOptions!=null&&(!Array.isArray(g.gameOptions)||gameOptionSpecs(g).length!==g.gameOptions.length))return null;
 if(g.integration==='native-host'&&(g.modes.includes('auto')||(g.leaguePlayers||[]).length||g.caseVersion!=null||g.networkVariant!=='coop'))return null;
 if(g.launchMode==='standalone'||g.modes.includes('standalone')){
  if(g.launchMode!=='standalone'||g.modes.length!==1||g.modes[0]!=='standalone'||(g.leaguePlayers||[]).length||g.onlineBots!==false||g.networkVersion!=null||g.caseVersion!=null)return null;
 }
 try{const entry=new URL(g.entry,base),cover=new URL(g.cover,base),spine=g.spine==null?null:new URL(g.spine,base),baseURL=new URL(base);
 if(!['http:','https:'].includes(entry.protocol)||!['http:','https:'].includes(cover.protocol)||!entry.pathname.endsWith('/index.html')||entry.username||entry.password||cover.username||cover.password)return null;
 // Deployed game pages must be on the archive's GitHub Pages origin or an explicitly registered HTTPS origin.
 if(entry.origin!==baseURL.origin&&entry.protocol!=='https:')return null;
 if(spine&&(!['http:','https:'].includes(spine.protocol)||spine.username||spine.password))return null;
 const supported=(g.supportedPlayers||Array.from({length:g.players.max-g.players.min+1},(_,i)=>g.players.min+i)).filter(x=>validInt(x,g.players.min,g.players.max));
 const leaguePlayers=[...new Set((g.leaguePlayers||[]).filter(x=>supported.includes(x)&&validInt(x,2,10)))];
 if(!supported.length)return null;
 return {...g,entry:entry.href,cover:cover.href,...(spine?{spine:spine.href}:{}),supportedPlayers:[...new Set(supported)].sort((a,b)=>a-b),leaguePlayers:g.modes.includes('auto')&&g.modes.includes('competitive')?leaguePlayers:[]};
 }catch{return null;}
}
export function normalizeResult(payload,match){
 if(!obj(payload)||payload.matchId!==match.id||payload.gameId!==match.gameId||payload.gameVersion!==match.gameVersion||payload.status!=='completed'||!Number.isFinite(payload.durationMs)||payload.durationMs<0)throw Error('경기 식별자 또는 결과 형식 오류');
 const base={matchId:match.id,gameId:match.gameId,gameVersion:match.gameVersion,status:'completed',durationMs:Math.round(payload.durationMs)};
 if(match.competition){
  const a=payload.ranking,n=match.players.length;if(!Array.isArray(a)||a.length!==n||new Set(a.map(x=>x?.seat)).size!==n||a.some(x=>!validInt(x?.seat,0,n-1)||!validInt(x?.rank,1,n)||(x.score!==null&&!Number.isFinite(x.score))))throw Error('참가자 순위 또는 점수 오류');
  const sorted=a.map(x=>x.rank).sort((a,b)=>a-b);if(sorted.some(x=>x!==sorted.indexOf(x)+1))throw Error('공동 순위 형식 오류');
  return {...base,ranking:a.map(x=>({seat:x.seat,rank:x.rank,score:x.score})).sort((a,b)=>a.seat-b.seat)};
 }
 const r=payload.result;if(!obj(r)||!['win','lose','draw','completed'].includes(r.outcome)||(r.score!==null&&!Number.isFinite(r.score)))throw Error('솔로/협력 결과 오류');
 return {...base,result:{outcome:r.outcome,score:r.score},...(match.mode==='multiplayer'&&typeof payload.endedAt==='string'&&Number.isFinite(Date.parse(payload.endedAt))?{endedAt:new Date(payload.endedAt).toISOString()}:{})};
}
export function makeMatch(game,players,{id=uid(),seed=(Math.random()*2**32)>>>0,mode='play',competition=true,seasonId=null}={}){
 if(game.launchMode==='standalone')throw Error('이 게임은 독립 실행 전용입니다.');
 return {id,gameId:game.id,gameName:game.nameKo,gameVersion:game.version,entry:game.entry,mode,seed:seed>>>0,competition,seasonId,players:players.map((p,seat)=>({seat,type:p.id===HUMAN?'human':'ai',character:p.id===HUMAN?null:p,...(p.id===HUMAN&&p.profile?{profile:normalizeProfile(p.profile)}:{})})),createdAt:new Date().toISOString()};
}
export function startPayload(m){return {matchId:m.id,gameId:m.gameId,gameVersion:m.gameVersion,mode:m.mode,seed:m.seed,players:m.players,...(m.options?{options:m.options}:{})};}
export const rankPoints=(n,rank,tie=1)=>n-rank-(tie-1)/2;
const BASE=[[[4,0],[0,6],[1,4],[0,5]],[[0,8],[2,2],[0,2],[3,3]],[[1,3],[1,2],[0,9],[2,1]],[[3,9],[1,9],[4,4],[1,5]],[[1,7],[2,4],[2,8],[3,2]],[[0,0],[4,8],[2,5],[2,7]],[[2,0],[3,7],[3,6],[4,9]],[[3,1],[0,1],[3,4],[1,8]],[[4,6],[3,5],[4,3],[0,7]],[[2,3],[4,1],[1,1],[4,5]]];
function fixture(id,round,table,stage,ids,seed,group=null){return {id:id+'-R'+round+'T'+table,round,table,stage,ids,seed:(seed+Math.imul(round*17+table,0x9e3779b9))>>>0,result:null,group};}
function regularMatches(id,pots,n,seed){
 const ids=pots.flat(),rand=rng(seed^0x812b1);
 if(n===4){const out=[];for(let r=0;r<10;r++)BASE.forEach((a,i)=>out.push(fixture(id,r+1,i+1,'regular',a.map(([p,j])=>pots[p][(j+r)%10]),seed)));return out;}
 // Each participant appears equally often in a cyclic attendance schedule.
 const k=({2:8,3:9,5:8,6:9,7:7,8:8,9:9,10:8})[n];if(!k)throw Error('지원 리그 인원 아님');
 const total=50*k/n;if(!Number.isInteger(total))throw Error('대진 수 불일치');
 let tables=Math.floor(50/n);while(total%tables)tables--;const rounds=total/tables,active=tables*n;
 const ordered=shuffle(ids,rand),pot=new Map(pots.flatMap((a,i)=>a.map(x=>[x,i])));
 const pairs=new Map(),byPot=new Map(ids.map(x=>[x,Array(5).fill(0)])),seatCount=new Map(ids.map(x=>[x,Array(n).fill(0)])),out=[];
 const pairKey=(x,y)=>x<y?x+'|'+y:y+'|'+x;
 for(let r=0;r<rounds;r++){
  let avail=Array.from({length:active},(_,i)=>ordered[(r*active+i)%50]);let best=null,bestCost=Infinity;
  for(let trial=0;trial<24;trial++){
   let pool=shuffle(avail,rand),groups=[],cost=0;
   const penalty=(x,y)=>30*(pairs.get(pairKey(x,y))||0)+Math.pow(byPot.get(x)[pot.get(y)],2)+Math.pow(byPot.get(y)[pot.get(x)],2);
   while(pool.length){const g=[pool.pop()];while(g.length<n){let index=0,min=Infinity;pool.forEach((x,i)=>{const v=g.reduce((s,y)=>s+penalty(x,y),0)+rand()*.1;if(v<min){min=v;index=i;}});cost+=min;g.push(pool.splice(index,1)[0]);}groups.push(g);}
   if(cost<bestCost){bestCost=cost;best=groups;}
  }
  best.forEach((group,t)=>{
   // Minimum-cost seating for each table, penalizing previously used seats.
   const dp=new Map([[0,{cost:0,seq:[]}]]);for(let mask=0;mask<(1<<n);mask++){const cur=dp.get(mask);if(!cur)continue;const s=cur.seq.length;if(s===n)continue;for(let j=0;j<n;j++)if(!(mask&(1<<j))){const mm=mask|(1<<j),cost=cur.cost+Math.pow(seatCount.get(group[j])[s]+1,2);if(!dp.has(mm)||dp.get(mm).cost>cost)dp.set(mm,{cost,seq:[...cur.seq,group[j]]});}}
   const g=dp.get((1<<n)-1).seq;g.forEach((x,s)=>{seatCount.get(x)[s]++;g.forEach(y=>{if(y!==x){byPot.get(x)[pot.get(y)]++;if(x<y)pairs.set(pairKey(x,y),(pairs.get(pairKey(x,y))||0)+1);}});});
   out.push(fixture(id,r+1,t+1,'regular',g,seed));
  });
 }
 return out;
}
export function scheduleReport(matches,ids,n){
 const rows=new Map(ids.map(x=>[x,{played:0,seats:Array(n).fill(0),opponents:new Set()}]));let repeat=0;
 const rounds=new Map();for(const m of matches){if(m.ids.length!==n||new Set(m.ids).size!==n)throw Error('경기 인원 오류');const r=rounds.get(m.round)||new Set();for(let i=0;i<n;i++){const x=m.ids[i],v=rows.get(x);if(!v||r.has(x))throw Error('라운드 중복/미등록 참가자');r.add(x);v.played++;v.seats[i]++;for(const y of m.ids)if(y!==x){if(v.opponents.has(y))repeat++;v.opponents.add(y);}}rounds.set(m.round,r);}
 const a=[...rows.values()];if(!a.length||a.some(x=>x.played!==a[0].played))throw Error('경기 수 불균형');
 return {played:a[0].played,rounds:rounds.size,repeat:repeat/2,minUnique:Math.min(...a.map(r=>r.opponents.size)),maxSeatDiff:Math.max(...a.map(r=>Math.max(...r.seats)-Math.min(...r.seats)))};
}
export function createSeason({game,characters,n,human=false,seed=(Math.random()*2**32)>>>0,prior=null,id=uid()}){
 if(!game.leaguePlayers.includes(n)||!game.modes.includes('auto')||!game.modes.includes('competitive'))throw Error('이 인원의 리그 미지원');
 const roster=characters.map(c=>structuredClone(c));if(roster.length!==50||new Set(roster.map(c=>c.id)).size!==50)throw Error('캐릭터 50명 필요');
 const rand=rng(seed),ordered=shuffle(roster,rand).sort((a,b)=>b.skill-a.skill);
 if(prior?.stage==='complete'&&prior.gameId===game.id){const prev=new Map(regularStandings(prior).map((r,i)=>[r.id,i]));ordered.sort((a,b)=>(prev.get(a.id)??99)-(prev.get(b.id)??99));}
 const order=ordered.map(c=>c.id);let omitted=null;if(human){const i=20+Math.floor(rand()*10);omitted=order[i];order[i]=HUMAN;}
 const pots=Array.from({length:5},(_,i)=>shuffle(order.slice(i*10,i*10+10),rand)),matches=regularMatches(id,pots,n,seed),report=scheduleReport(matches,order,n);
 if(n===4&&(report.played!==8||report.repeat||report.maxSeatDiff))throw Error('4인 기존 대진 오류');
 return {id,gameId:game.id,gameVersion:game.version,gameName:game.nameKo,n,human,omitted,seed,roster,order,pots,matches,report,stage:'regular',seedBasis:prior?'previous':'skill',createdAt:new Date().toISOString()};
}
export function standings(season,matches,ids,tieOrder=ids,regular=false){
 const rows=new Map(ids.map(id=>[id,{id,played:0,points:0,wins:0,seconds:0,sos:0,opponents:[]}]));
 for(const m of matches){if(!m.result)continue;const a=m.result.ranking;
  for(const x of a){const id=m.ids[x.seat],row=rows.get(id);if(!row)continue;const tie=a.filter(y=>y.rank===x.rank).length;row.played++;row.points+=rankPoints(m.ids.length,x.rank,tie);if(x.rank===1)row.wins+=1/tie;if(x.rank<=2&&x.rank+tie-1>=2)row.seconds+=1/tie;row.opponents.push(...m.ids.filter(y=>y!==id));}
 }
 for(const row of rows.values())row.sos=row.opponents.reduce((v,id)=>v+(rows.get(id)?.points||0),0);
 const order=new Map(tieOrder.map((x,i)=>[x,i]));
 return [...rows.values()].sort((a,b)=>b.points-a.points||b.wins-a.wins||(regular?(b.sos-a.sos||b.seconds-a.seconds):0)||(order.get(a.id)??99)-(order.get(b.id)??99)).map((r,i)=>({...r,rank:i+1}));
}
export function regularStandings(s){return standings(s,s.matches.filter(m=>m.stage==='regular'),s.order,s.order,true);}
export function stageStandings(s){const ms=s.matches.filter(m=>m.stage===s.stage),order=regularStandings(s).map(x=>x.id);return standings(s,ms,[...new Set(ms.flatMap(m=>m.ids))],order);}
function addPlayoff(s,stage,groups,legs){
 const start=Math.max(...s.matches.map(m=>m.round))+1;for(let r=0;r<legs;r++)groups.forEach((g,i)=>{const offset=(s.seed+i+r*Math.ceil(g.length/2))%g.length;const ids=g.map((_,j)=>g[(j+offset)%g.length]);s.matches.push(fixture(s.id,start+r,i+1,stage,ids,s.seed,i));});s.stage=stage;
}
function advance(s){
 const ms=s.matches.filter(m=>m.stage===s.stage);if(!ms.length||ms.some(m=>!m.result))return;
 const order=regularStandings(s).map(x=>x.id);
 if(s.stage==='regular'){
  if(s.n===2){const top=order.slice(0,16);addPlayoff(s,'round16',Array.from({length:8},(_,i)=>[top[i],top[15-i]]),2);}
  else if(s.n===3){addPlayoff(s,'semi',[[0,5,6],[1,4,7],[2,3,8]].map(g=>g.map(i=>order[i])),2);}
  else if(s.n===4){addPlayoff(s,'semi',[[0,7,8,15],[1,6,9,14],[2,5,10,13],[3,4,11,12]].map(g=>g.map(i=>order[i])),2);}
  else addPlayoff(s,'final',[order.slice(0,s.n)],2);
 }else if(s.stage==='final'){s.championId=stageStandings(s)[0].id;s.stage='complete';s.completedAt=new Date().toISOString();}
 else{
  const groups=[...new Set(ms.map(m=>m.group))].map(g=>ms.filter(m=>m.group===g));
  const winners=groups.map(a=>standings(s,a,a[0].ids,order)[0].id);
  if(s.n===2&&winners.length>2){const sorted=winners.sort((a,b)=>order.indexOf(a)-order.indexOf(b));addPlayoff(s,winners.length===8?'quarter':'semi',Array.from({length:sorted.length/2},(_,i)=>[sorted[i],sorted[sorted.length-1-i]]),2);}
  else addPlayoff(s,'final',[winners],2);
 }
}
export const stageName=s=>({regular:'정규리그',round16:'16강',quarter:'8강',semi:'준결승',final:'결승',complete:'완료'})[s]||s;
export function pendingRound(s){const ms=s.matches.filter(m=>m.stage===s.stage&&!m.result);if(!ms.length)return [];const r=Math.min(...ms.map(m=>m.round));return ms.filter(m=>m.round===r);}
export function acceptLeague(s,id,result){const m=s.matches.find(m=>m.id===id);if(!m)throw Error('등록되지 않은 리그 경기');if(m.result){if(JSON.stringify(m.result)!==JSON.stringify(result))throw Error('이미 다른 결과가 저장되었습니다');return false;}if(!pendingRound(s).some(x=>x.id===id))throw Error('현재 라운드 경기만 등록 가능합니다');m.result=result;advance(s);return true;}
export const label=(s,id)=>id===HUMAN?'나':s.roster.find(c=>c.id===id)?.name||id;
export const resultLabel=(r)=>r.ranking?((r.ranking.find(x=>x.seat===r.players?.find(p=>p.type==='human')?.seat)?.rank??'–')+'위'):({win:'승리',lose:'패배',draw:'무승부',completed:'완료'})[r.result?.outcome]||'완료';
// Offline BoardGameGeek metadata helpers (kept separate from BAG1 game.json so CASE hashes remain intact).
export function validateBggMap(data){
 if(!obj(data)||!obj(data.games))return {};
 const out={};
 const intArr=(a)=>Array.isArray(a)?[...new Set(a.filter(x=>validInt(x,1,20)))].sort((x,y)=>x-y):[];
 for(const [id,v] of Object.entries(data.games)){
  if(!isId(id)||!obj(v))continue;
  const bggId=v.bggId==null?null:(validInt(v.bggId,1,10000000)?v.bggId:null);
  const rating=typeof v.rating==='number'&&Number.isFinite(v.rating)&&v.rating>=1&&v.rating<=10?Math.round(v.rating*100)/100:null;
  const weight=typeof v.weight==='number'&&Number.isFinite(v.weight)&&v.weight>=1&&v.weight<=5?Math.round(v.weight*100)/100:null;
  const rank=v.rank==null?null:(validInt(v.rank,1,1000000)?v.rank:null);
  const bestPlayers=intArr(v.bestPlayers);
  const recPlayers=[...new Set([...intArr(v.recPlayers),...bestPlayers])].sort((x,y)=>x-y);
  const note=typeof v.note==='string'&&v.note.trim()?v.note.trim().slice(0,120):null;
  const updatedAt=typeof v.updatedAt==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v.updatedAt)?v.updatedAt:null;
  out[id]={bggId,rating,weight,rank,bestPlayers,recPlayers,note,updatedAt};
 }
 return out;
}
export function weightTier(w){
 if(typeof w!=='number'||!Number.isFinite(w))return '';
 if(w<1.5)return '가벼움';
 if(w<2.2)return '쉬움';
 if(w<3.0)return '보통';
 if(w<3.8)return '전략';
 return '헤비';
}
export function formatPlayerList(nums){
 const a=[...new Set((nums||[]).filter(n=>Number.isInteger(n)&&n>0))].sort((x,y)=>x-y);
 if(!a.length)return '';
 const parts=[];
 for(let i=0;i<a.length;){
  let j=i;while(j+1<a.length&&a[j+1]===a[j]+1)j++;
  parts.push(i===j?String(a[i]):a[i]+'–'+a[j]);
  i=j+1;
 }
 return parts.join(', ')+'인';
}
export function bggFitForCount(bgg,n){
 if(!bgg||!Number.isInteger(n))return null;
 if(bgg.bestPlayers?.includes(n))return 'best';
 if(bgg.recPlayers?.includes(n))return 'rec';
 return 'ok';
}
export function playerRecSummary(bgg,supported=[]){
 if(!bgg)return '';
 const allow=supported.length?new Set(supported):null;
 const keep=arr=>(arr||[]).filter(n=>!allow||allow.has(n));
 const best=keep(bgg.bestPlayers),rec=keep(bgg.recPlayers);
 const parts=[];
 if(best.length)parts.push('베스트 '+formatPlayerList(best));
 if(rec.length&&JSON.stringify(rec)!==JSON.stringify(best))parts.push('추천 '+formatPlayerList(rec));
 return parts.join(' · ');
}
export function bggUrl(bgg){return bgg?.bggId?'https://boardgamegeek.com/boardgame/'+bgg.bggId:null;}

