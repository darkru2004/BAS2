// Update BAS2/data/bgg.json from BoardGameGeek XML API2 (requires BGG_API_TOKEN).
// Usage:
//   BGG_API_TOKEN=... node tools/update-bgg.mjs
//   BGG_API_TOKEN=... node tools/update-bgg.mjs --add <gameId> <bggId> [--note "..."]
//   BGG_API_TOKEN=... node tools/update-bgg.mjs --id <gameId>
//   BGG_API_TOKEN=... node tools/update-bgg.mjs --search "<english game title>"
//   node tools/update-bgg.mjs --check
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {validateBggMap} from '../src/core.mjs';

const BGG_FILE=new URL('../data/bgg.json',import.meta.url);
const GAMES_FILE=new URL('../data/games.json',import.meta.url);
const API_BASE='https://boardgamegeek.com/xmlapi2';
const TODAY=()=>new Date().toISOString().slice(0,10);

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function attr(tag,name){
 const m=tag.match(new RegExp(`\\b${name}="([^"]*)"`));
 return m?m[1]:null;
}
function numAttr(block,regex){
 const m=block.match(regex);
 if(!m)return null;
 const n=Number(m[1]);
 return Number.isFinite(n)&&n>0?n:null;
}

export function parseBggThingXml(xml){
 const out=new Map();
 const items=xml.match(/<item\b[\s\S]*?<\/item>/g)||[];
 for(const item of items){
  const open=item.match(/<item\b[^>]*>/)?.[0]||'';
  const id=Number(attr(open,'id'));
  if(!Number.isInteger(id)||id<=0)continue;
  const rating=numAttr(item,/<average\s+value="([^"]+)"/);
  const weight=numAttr(item,/<averageweight\s+value="([^"]+)"/);
  const rankRaw=item.match(/<rank\b[^>]*name="boardgame"[^>]*\/>/)?.[0];
  const rankVal=rankRaw?Number(attr(rankRaw,'value')):NaN;
  const rank=Number.isInteger(rankVal)&&rankVal>0?rankVal:null;
  const bestPlayers=[],recPlayers=[];
  const poll=item.match(/<poll\b[^>]*name="suggested_numplayers"[\s\S]*?<\/poll>/)?.[0]||'';
  const groups=poll.match(/<results\b[^>]*>[\s\S]*?<\/results>/g)||[];
  let maxBestVotes=0;
  const rows=[];
  for(const g of groups){
   const gOpen=g.match(/<results\b[^>]*>/)?.[0]||'';
   const label=attr(gOpen,'numplayers')||'';
   if(!/^\d+$/.test(label))continue;
   const n=Number(label);
   if(!Number.isInteger(n)||n<1||n>20)continue;
   const vote=name=>{
    const m=g.match(new RegExp(`<result\\b[^>]*value="${name}"[^>]*\\/>`));
    return m?Number(attr(m[0],'numvotes'))||0:0;
   };
   const best=vote('Best'),rec=vote('Recommended'),notRec=vote('Not Recommended');
   const total=best+rec+notRec;
   if(total<5)continue;
   rows.push({n,best,rec,notRec,total});
   if(best>=rec&&best>=notRec&&best>maxBestVotes)maxBestVotes=best;
  }
  for(const r of rows){
   if(r.best+r.rec>r.notRec)recPlayers.push(r.n);
   if(maxBestVotes>0&&r.best>=r.rec&&r.best>=r.notRec&&r.best>=maxBestVotes*0.8)bestPlayers.push(r.n);
  }
  out.set(id,{
   bggId:id,
   rating:rating==null?null:Math.round(rating*100)/100,
   weight:weight==null?null:Math.round(weight*100)/100,
   rank,
   bestPlayers:bestPlayers.sort((a,b)=>a-b),
   recPlayers:[...new Set([...recPlayers,...bestPlayers])].sort((a,b)=>a-b),
  });
 }
 return out;
}

async function bggFetch(path,token){
 const headers={'Accept':'application/xml'};
 if(token)headers['Authorization']=`Bearer ${token}`;
 for(let attempt=0;attempt<5;attempt++){
  const res=await fetch(`${API_BASE}${path}`,{headers});
  if(res.status===202){await sleep(1500*(attempt+1));continue;}
  if(res.status===401||res.status===403){
   throw Error('BGG API 인증 필요(HTTP '+res.status+'). https://boardgamegeek.com/using_the_xml_api 에서 무료 API 토큰 발급 후 BGG_API_TOKEN 환경변수로 전달하세요.');
  }
  if(!res.ok)throw Error('BGG API 요청 실패: HTTP '+res.status+' ('+path+')');
  return res.text();
 }
 throw Error('BGG API 대기 시간 초과(202 반복)');
}

export async function fetchBggByIds(ids,token=process.env.BGG_API_TOKEN){
 const uniq=[...new Set(ids.filter(x=>Number.isInteger(x)&&x>0))];
 const result=new Map();
 for(let i=0;i<uniq.length;i+=20){
  const chunk=uniq.slice(i,i+20);
  const xml=await bggFetch(`/thing?id=${chunk.join(',')}&stats=1`,token);
  for(const [k,v] of parseBggThingXml(xml))result.set(k,v);
  if(i+20<uniq.length)await sleep(1000);
 }
 return result;
}

async function main(){
 const args=process.argv.slice(2);
 const token=process.env.BGG_API_TOKEN||'';
 const catalog=JSON.parse(await readFile(GAMES_FILE,'utf8'));
 const raw=JSON.parse(await readFile(BGG_FILE,'utf8'));
 const current=validateBggMap(raw);

 if(args.includes('--check')){
  const missing=catalog.games.filter(g=>!current[g.id]).map(g=>g.id);
  const noId=catalog.games.filter(g=>current[g.id]&&!current[g.id].bggId).map(g=>g.id);
  console.log(`등록 게임 ${catalog.games.length}개 · BGG 항목 ${Object.keys(current).length}개`);
  if(missing.length)console.log('미등록:',missing.join(', '));
  if(noId.length)console.log('bggId 미지정:',noId.join(', '));
  process.exit(missing.length?1:0);
 }

 const searchIdx=args.indexOf('--search');
 if(searchIdx>=0){
  const q=args[searchIdx+1];
  if(!q)throw Error('--search "게임 영문명" 필요');
  const xml=await bggFetch(`/search?type=boardgame&query=${encodeURIComponent(q)}`,token);
  const items=(xml.match(/<item\b[\s\S]*?<\/item>/g)||[]).slice(0,10);
  for(const it of items){
   const open=it.match(/<item\b[^>]*>/)?.[0]||'';
   const id=attr(open,'id');
   const name=it.match(/<name\b[^>]*value="([^"]*)"/)?.[1]||'';
   const year=it.match(/<yearpublished\b[^>]*value="([^"]*)"/)?.[1]||'';
   console.log(`${id}\t${name}${year?` (${year})`:''}`);
  }
  return;
 }

 const addIdx=args.indexOf('--add');
 const idIdx=args.indexOf('--id');
 const noteIdx=args.indexOf('--note');
 const noteOverride=noteIdx>=0?args[noteIdx+1]:undefined;

 const targets=new Map();
 if(addIdx>=0){
  const gid=args[addIdx+1],bid=Number(args[addIdx+2]);
  if(!gid||!Number.isInteger(bid)||bid<=0)throw Error('사용법: --add <gameId> <bggId> [--note "..."]');
  targets.set(gid,bid);
 }else if(idIdx>=0){
  const gid=args[idIdx+1];
  const bid=current[gid]?.bggId;
  if(!bid)throw Error(`${gid}의 bggId가 data/bgg.json에 없습니다. --add ${gid} <bggId>를 사용하세요.`);
  targets.set(gid,bid);
 }else{
  for(const [gid,entry] of Object.entries(current)){
   if(entry.bggId)targets.set(gid,entry.bggId);
  }
 }
 if(!targets.size){console.log('갱신 대상 없음');return;}

 const fetched=await fetchBggByIds([...targets.values()],token);
 const today=TODAY();
 const next={schemaVersion:1,source:'BoardGameGeek',updatedAt:today,games:{...current}};
 let updated=0;
 for(const [gid,bid] of targets){
  const data=fetched.get(bid);
  if(!data){console.warn(`경고: BGG ID ${bid} (${gid}) 응답 없음`);continue;}
  next.games[gid]={
   ...data,
   note:noteOverride!==undefined?(noteOverride||null):(current[gid]?.note??null),
   updatedAt:today,
  };
  updated++;
  console.log(`갱신: ${gid} (#${bid}) ★${data.rating??'-'} W${data.weight??'-'} #${data.rank??'-'} best=[${data.bestPlayers.join(',')}] rec=[${data.recPlayers.join(',')}]`);
 }
 await writeFile(BGG_FILE,JSON.stringify(next,null,2)+'\n','utf8');
 console.log(`완료: ${updated}/${targets.size}개 저장 -> data/bgg.json`);
}

if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
 main().catch(e=>{console.error(e.message);process.exit(1);});
}
