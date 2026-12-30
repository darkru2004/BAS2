import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateCharacters,catalogEntry,createSeason,regularStandings,pendingRound,acceptLeague,normalizeResult,makeMatch,HUMAN,rankPoints} from '../src/core.mjs';
import {initialState,mergeBackup,exportBackup} from '../src/storage.mjs';
const chars=validateCharacters(JSON.parse(await readFile(new URL('../data/characters.json',import.meta.url),'utf8')));
const game={id:'test-fixture',nameKo:'검증',version:'0.0.1',modes:['competitive','auto'],leaguePlayers:[2,3,4,5,6,7,8,9,10],entry:'https://example.com/index.html'};
test('50 canonical characters and matching image packs',async()=>{assert.equal(chars.length,50);assert(!chars.some(c=>['mario','doraemon','ash','spider-man'].includes(c.id)||c.status==='retired'));const art=JSON.parse(await readFile(new URL('../data/character-art/index.json',import.meta.url),'utf8'));assert.deepEqual([...art.ids].sort(),chars.map(c=>c.id).sort());});
test('all supported league sizes can complete a season',()=>{for(let n=2;n<=10;n++){let s=createSeason({game,characters:chars,n,seed:42,human:true,id:'season-'+n});assert.equal(s.order.length,50);assert(s.order.includes(HUMAN));if(n===4){assert.equal(s.matches.length,100);assert.equal(s.report.played,8);assert.equal(s.report.repeat,0);assert.equal(s.report.maxSeatDiff,0);}let c=0;while(s.stage!=='complete'){const f=pendingRound(s)[0];assert(f);const result={ranking:f.ids.map((id,seat)=>({seat,rank:(seat+f.round)%n+1,score:seat}))};assert.equal(acceptLeague(s,f.id,result),true);assert.equal(acceptLeague(s,f.id,result),false);assert(++c<500);}assert(s.championId);assert(regularStandings(s).every(r=>r.played===s.report.played));}});
test('strict result validation and tied ranks',()=>{const m=makeMatch(game,[{id:HUMAN},chars[0],chars[1]],{id:'m'});const p={matchId:'m',gameId:game.id,gameVersion:game.version,status:'completed',durationMs:5,ranking:[{seat:0,rank:1,score:3},{seat:1,rank:1,score:3},{seat:2,rank:3,score:2}]};assert.equal(normalizeResult(p,m).ranking.length,3);assert.equal(rankPoints(3,1,2),1.5);assert.throws(()=>normalizeResult({...p,ranking:[{seat:0,rank:1,score:3},{seat:1,rank:1,score:3},{seat:2,rank:2,score:2}]},m));assert.throws(()=>normalizeResult({...p,matchId:'other'},m));});
test('catalog only accepts compatible games and valid URLs',()=>{const g={...game,nameEn:'Fixture',protocolVersion:1,players:{min:2,max:3},cover:'https://example.com/cover.webp'};assert.deepEqual(catalogEntry(g,'https://example.com/BAS2/').leaguePlayers,[2,3]);assert.equal(catalogEntry({...g,entry:'javascript:alert(1)'},'https://example.com/BAS2/'),null);assert.equal(catalogEntry({...g,spine:'data/spines/game.webp'},'https://example.com/BAS2/').spine,'https://example.com/BAS2/data/spines/game.webp');assert.equal(catalogEntry({...g,spine:'javascript:alert(1)'},'https://example.com/BAS2/'),null);});
test('backup merge deduplicates and rejects divergent record',()=>{const a=initialState(),b=initialState();a.records.push({id:'one',gameId:'test',x:1});b.records.push({id:'one',gameId:'test',x:1});assert.equal(mergeBackup(a,exportBackup(b)).records.length,1);b.records[0].x=2;assert.throws(()=>mergeBackup(a,exportBackup(b)));});

test('connection sends START only to correct READY sender and ACK after durable result',async()=>{
 const {connectGame}=await import('../src/connection.mjs');
 const win=new EventTarget();
 let frame,posted=[],stored=0;
 globalThis.window=win;globalThis.location={href:'https://example.com/BAS2/'};
 globalThis.document={createElement(){frame={contentWindow:{postMessage(m,origin){posted.push({m,origin});}},remove(){},set src(x){this.url=x;}};return frame;}};
 const m=makeMatch(game,[{id:HUMAN},chars[0]],{id:'conn'});
 const send=(type,payload,source=frame.contentWindow,origin='https://example.com')=>{const e=new Event('message');Object.defineProperties(e,{source:{value:source},origin:{value:origin},data:{value:{type,protocolVersion:1,payload}}});win.dispatchEvent(e);};
 try{
  const ctrl=new AbortController();let savedCalled=false;
  const pending=connectGame({match:m,container:{append(){}},signal:ctrl.signal,onSaved:()=>{savedCalled=true;ctrl.abort();},onResult:async()=>{stored++;await new Promise(r=>setTimeout(r,10));}});
  send('READY',{gameId:game.id,gameVersion:game.version},{});
  send('READY',{gameId:game.id,gameVersion:game.version},frame.contentWindow,'https://other.example');
  assert.equal(posted.length,0);
  send('READY',{gameId:game.id,gameVersion:game.version});
  assert.equal(posted[0].m.type,'START');
  const result={matchId:m.id,gameId:m.gameId,gameVersion:m.gameVersion,status:'completed',durationMs:1,ranking:[{seat:0,rank:1,score:1},{seat:1,rank:2,score:0}]};
  send('RESULT',result);send('RESULT',result);assert.equal(posted.length,1);
  await pending;assert.equal(stored,1);assert.equal(savedCalled,true);assert.equal(posted[1].m.type,'ACK');assert.equal(posted[1].origin,'https://example.com');
 }finally{delete globalThis.document;delete globalThis.window;delete globalThis.location;}
});

test('PWA manifest has independent identity and valid launcher icons',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../manifest.webmanifest',import.meta.url),'utf8'));
 assert.equal(manifest.id,'./');assert.equal(manifest.scope,'./');assert.equal(manifest.display,'standalone');
 assert(manifest.icons.some(i=>i.purpose==='maskable'));
 for(const icon of manifest.icons){
  const bytes=await readFile(new URL('../'+icon.src,import.meta.url));
  assert.equal(bytes.subarray(1,4).toString(),'PNG');
  const [w,h]=icon.sizes.split('x').map(Number);assert.equal(bytes.readUInt32BE(16),w);assert.equal(bytes.readUInt32BE(20),h);
 }
 const sw=await readFile(new URL('../sw.js',import.meta.url),'utf8');assert(sw.includes("bas2-shell-")&&sw.includes("__BAS2_BUILD__")&&!sw.includes("BAG1"));
});

test('standalone-only cannot claim a managed match or online mode',()=>{
 const g={id:'local-fixture',nameKo:'로컬 검증',version:'1.0.0',protocolVersion:1,entry:'https://example.com/local/index.html',cover:'https://example.com/local/cover.png',players:{min:2,max:6},modes:['standalone'],launchMode:'standalone',leaguePlayers:[],onlineBots:false};
 const base='https://example.com/BAS2/';
 assert.ok(catalogEntry(g,base));
 for(const patch of [{modes:['standalone','auto']},{leaguePlayers:[2]},{networkVersion:1},{onlineBots:true},{caseVersion:'0.1.0'},{launchMode:null}])assert.equal(catalogEntry({...g,...patch},base),null);
 assert.throws(()=>makeMatch(g,[{id:HUMAN}]),/독립 실행 전용/);
});
test('native cooperative integration opts into multiplayer and never league',async()=>{
 const {gameOptionValues}=await import('../src/core.mjs');
 const g={...game,id:'native-coop',protocolVersion:1,players:{min:2,max:6},cover:'https://example.com/cover.png',modes:['coop','multiplayer'],leaguePlayers:[],networkVersion:1,networkVariant:'coop',integration:'native-host',onlineBots:true,gameOptions:[{id:'difficulty',label:'난이도',default:'normal',choices:[{value:'normal',label:'보통'},{value:'hard',label:'어려움'}]}]};
 assert(catalogEntry(g,'https://example.com/BAS2/'));assert.equal(catalogEntry({...g,modes:[...g.modes,'auto']},'https://example.com/BAS2/'),null);
 assert.deepEqual(gameOptionValues(g,{difficulty:'hard',unknown:'no'}),{difficulty:'hard'});
 assert.deepEqual(gameOptionValues(g,{difficulty:'fake'}),{difficulty:'normal'});
 const m=makeMatch(g,[{id:HUMAN},{id:HUMAN}],{id:'coop',mode:'multiplayer',competition:false});
 const p={matchId:m.id,gameId:g.id,gameVersion:g.version,status:'completed',durationMs:100,endedAt:'2026-12-28T00:01:00.000Z',result:{outcome:'win',score:3}};
 assert.deepEqual(normalizeResult(p,m).result,{outcome:'win',score:3});
 assert.equal(normalizeResult(p,m).endedAt,p.endedAt);
 assert.throws(()=>normalizeResult({...p,result:undefined,ranking:[{seat:0,rank:1,score:3}]},m));
});
test('BGG offline catalog covers all registered games and XML parser extracts stats',async()=>{
 const {validateBggMap,weightTier,formatPlayerList,bggFitForCount,playerRecSummary}=await import('../src/core.mjs');
 const {parseBggThingXml}=await import('../tools/update-bgg.mjs');
 const gamesDoc=JSON.parse(await readFile(new URL('../data/games.json',import.meta.url),'utf8'));
 const bggDoc=JSON.parse(await readFile(new URL('../data/bgg.json',import.meta.url),'utf8'));
 const map=validateBggMap(bggDoc);
 assert.equal(bggDoc.schemaVersion,1);
 for(const g of gamesDoc.games){
  const entry=map[g.id];
  assert.ok(entry,`missing BGG entry for ${g.id}`);
  assert.ok(entry.rating>=1&&entry.rating<=10,`invalid rating for ${g.id}`);
  assert.ok(entry.weight>=1&&entry.weight<=5,`invalid weight for ${g.id}`);
 }
 assert.equal(weightTier(1.4),'가벼움');
 assert.equal(weightTier(1.95),'쉬움');
 assert.equal(weightTier(2.23),'보통');
 assert.equal(formatPlayerList([2,3,4,6]),'2–4, 6인');
 assert.equal(bggFitForCount(map.scout,4),'best');
 assert.equal(bggFitForCount(map.scout,3),'rec');
 assert.equal(bggFitForCount(map.scout,2),'ok');
 assert.equal(playerRecSummary(map.scout,[2,3,4,5]),'베스트 4인 · 추천 3–5인');
 const sample=`<items><item type="boardgame" id="291453"><poll name="suggested_numplayers"><results numplayers="2"><result value="Best" numvotes="1"/><result value="Recommended" numvotes="10"/><result value="Not Recommended" numvotes="30"/></results><results numplayers="3"><result value="Best" numvotes="20"/><result value="Recommended" numvotes="60"/><result value="Not Recommended" numvotes="5"/></results><results numplayers="4"><result value="Best" numvotes="100"/><result value="Recommended" numvotes="30"/><result value="Not Recommended" numvotes="1"/></results></poll><statistics><ratings><average value="7.76123"/><ranks><rank name="boardgame" value="112"/></ranks><averageweight value="1.4021"/></ratings></statistics></item></items>`;
 const parsed=parseBggThingXml(sample).get(291453);
 assert.deepEqual(parsed,{bggId:291453,rating:7.76,weight:1.4,rank:112,bestPlayers:[4],recPlayers:[3,4]});
});
