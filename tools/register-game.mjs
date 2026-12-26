// Register a completed, locally extracted game folder into BAS2 data/games.json.
// Usage: node tools/register-game.mjs /path/to/game https://darkru2004.github.io/BAG1/game-id/
import {readFile,writeFile,readdir,stat,realpath} from 'node:fs/promises';
import {resolve,relative,join,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {catalogEntry} from '../src/core.mjs';
const [dir,url]=process.argv.slice(2);
if(!dir||!url)throw Error('사용법: node tools/register-game.mjs 게임폴더 공개폴더URL');
const root=await realpath(dir),base=new URL(url.endsWith('/')?url:url+'/');
if(base.protocol!=='https:'||base.search||base.hash||base.username||base.password)throw Error('공개 HTTPS 게임 폴더 URL 필요');
const meta=JSON.parse(await readFile(join(root,'game.json'),'utf8'));
if(typeof meta.cover!=='string'||meta.cover.includes('\\')||meta.cover.startsWith('/')||meta.cover.split('/').some(v=>v==='..')||/^[a-z][a-z0-9+.-]*:/i.test(meta.cover))throw Error('커버는 게임 폴더 내부 상대 경로여야 합니다.');
const cover=await realpath(join(root,meta.cover));if(!cover.startsWith(root+sep)||!(await stat(cover)).isFile())throw Error('커버 파일이 없습니다.');
// New deliveries must include real, independently drawn side art, not a front
// cover reference or CSS title. Validate the local file and exact 1:4 dimensions.
if(typeof meta.spine!=='string'||!meta.spine.trim()||meta.spine.includes('\\')||meta.spine.startsWith('/')||meta.spine.split('/').some(v=>v==='..')||/^[a-z][a-z0-9+.-]*:/i.test(meta.spine)||/[?#]/.test(meta.spine)||!(/\.(webp|png)$/i.test(meta.spine)))throw Error('측면 아트는 게임 폴더 내부 WebP/PNG 상대 경로여야 합니다.');
const spine=await realpath(join(root,meta.spine));if(!spine.startsWith(root+sep)||spine===cover||!(await stat(spine)).isFile())throw Error('별도 측면 아트 파일이 없습니다.');
function imageDimensions(b){
 if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.toString('ascii',12,16)==='IHDR')return [b.readUInt32BE(16),b.readUInt32BE(20)];
 if(b.length<20||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WEBP')return [];
 for(let off=12;off+8<=b.length;){
  const chunk=b.toString('ascii',off,off+4),len=b.readUInt32LE(off+4),i=off+8;if(i+len>b.length)return [];
  if(chunk==='VP8X'&&len>=10)return [1+b.readUIntLE(i+4,3),1+b.readUIntLE(i+7,3)];
  if(chunk==='VP8 '&&len>=10&&b[i+3]===0x9d&&b[i+4]===1&&b[i+5]===0x2a)return [b.readUInt16LE(i+6)&0x3fff,b.readUInt16LE(i+8)&0x3fff];
  if(chunk==='VP8L'&&len>=5&&b[i]===0x2f){const v=b.readUInt32LE(i+1);return [1+(v&0x3fff),1+((v>>>14)&0x3fff)];}
  off=i+len+(len%2);
 }
 return [];
}
const [spineW,spineH]=imageDimensions(await readFile(spine));if(spineW!==256||spineH!==1024)throw Error('측면 아트는 정확히 256×1024px(1:4)이어야 합니다.');
const [coverW,coverH]=imageDimensions(await readFile(cover));if(coverW!==1024||coverH!==1024)throw Error('정면 커버 아트는 정확히 1024×1024px이어야 합니다.');

const index=await realpath(join(root,'index.html'));if(!index.startsWith(root+sep)||!(await stat(index)).isFile())throw Error('index.html이 없습니다.');
const entry=catalogEntry({...meta,entry:new URL('index.html',base).href,cover:new URL(meta.cover,base).href,spine:new URL(meta.spine,base).href},'https://darkru2004.github.io/BAS2/');
if(!entry)throw Error('게임 등록 정보 오류');
const files=[];async function walk(p){for(const e of (await readdir(p,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){if(e.name==='.git'||e.name==='node_modules')throw Error('납품 폴더에 개발용 디렉터리가 포함됐습니다: '+e.name);const path=join(p,e.name);if(e.isSymbolicLink())throw Error('심볼릭 링크 금지');if(e.isDirectory())await walk(path);else if(e.isFile())files.push(path);else throw Error('지원하지 않는 파일');}}
await walk(root);let bytes=0;const hash=createHash('sha256');for(const p of files){const st=await stat(p);if(st.size>100*1024*1024)throw Error('일반 Git 파일 크기 한계 초과: '+relative(root,p));bytes+=st.size;const data=await readFile(p);hash.update(relative(root,p).replaceAll(sep,'/'));hash.update('\0');hash.update(createHash('sha256').update(data).digest());}
const reg=new URL('../data/games.json',import.meta.url);const catalog=JSON.parse(await readFile(reg,'utf8'));const previous=catalog.games.find(g=>g.id===meta.id);
if(previous&&previous.version===meta.version&&!(Number.isInteger(meta.uiRevision)&&meta.uiRevision>(previous.uiRevision||0)))throw Error('게임 버전 또는 표시 전용 uiRevision을 증가시키세요.');
const prefix=base.pathname.split('/').slice(0,-2).join('/')+'/';const archiveBytes=catalog.games.filter(g=>g.id!==meta.id&&new URL(g.entry).origin===base.origin&&new URL(g.entry).pathname.startsWith(prefix)).reduce((s,g)=>s+(g.bytes||0),0);
if(archiveBytes+bytes>=850000000)throw Error('보관소 운영 기준 850MB 초과. 다른 보관소를 지정하세요.');
const item={...meta,entry:entry.entry,cover:entry.cover,spine:entry.spine,bytes,sha256:hash.digest('hex')};
if(previous)catalog.games=catalog.games.map(g=>g.id===meta.id?item:g);else catalog.games.push(item);
await writeFile(reg,JSON.stringify(catalog,null,2)+'\n');console.log('등록 목록 갱신:',meta.id,meta.version,bytes,'bytes');
