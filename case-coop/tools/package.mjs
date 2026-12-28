/** BAS2 COOP CASE build / registration gate. Node 20+. No npm packages. */
import {readFile,writeFile,mkdir,stat,readdir,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve,relative,sep} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {VERSION,validateManifest}=require('../runtime.js');
const runtimePath=new URL('../runtime.js',import.meta.url);
const runtime=await readFile(runtimePath,'utf8');
export const sha256=data=>createHash('sha256').update(data).digest('hex');
export const runtimeSha=sha256(runtime);
const runtimeTag='<script id="ba-case-runtime">\n'+runtime+'</script>';
const manifestTag=m=>'<script type="application/json" id="ba-case-manifest">'+JSON.stringify(m).replaceAll('<','\\u003c')+'</script>';
const once=(s,mark)=>s.split(mark).length===2;
const err=m=>{throw new Error(m);};
async function relativeFile(root,name){
 if(typeof name!=='string'||!name||name.includes('\\')||name.startsWith('/')||/[?#:]/.test(name)||name.split('/').some(x=>x==='..'||!x))err('경로 오류: '+name);
 const p=await realpath(join(root,name));if(!p.startsWith(root+sep)||!(await stat(p)).isFile())err('패키지 내부 파일 필요: '+name);
 return p;
}
function imageDims(b){
 if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&b.toString('ascii',12,16)==='IHDR')return [b.readUInt32BE(16),b.readUInt32BE(20)];
 if(b.length>=30&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
  for(let off=12;off+8<=b.length;){const k=b.toString('ascii',off,off+4),n=b.readUInt32LE(off+4),i=off+8;if(i+n>b.length)break;
   if(k==='VP8X'&&n>=10)return [1+b.readUIntLE(i+4,3),1+b.readUIntLE(i+7,3)];
   if(k==='VP8 '&&n>=10&&b[i+3]===0x9d&&b[i+4]===1&&b[i+5]===0x2a)return [b.readUInt16LE(i+6)&0x3fff,b.readUInt16LE(i+8)&0x3fff];
   if(k==='VP8L'&&n>=5&&b[i]===0x2f){const v=b.readUInt32LE(i+1);return [1+(v&0x3fff),1+((v>>>14)&0x3fff)];}
   off=i+n+(n%2);
  }
 }return [];
}
function staticSource(s){
 if(!once(s,'BAS2Case.attach('))err('게임 소스는 BAS2Case.attach(...) 1회 호출 필요');
 // These checks catch accidental rewrites / external dependencies, not adversarial source code.
 if(/\b(?:window|globalThis|self)\s*\.\s*parent\s*\.\s*postMessage\b|\bparent\s*\.\s*postMessage\b|\b(?:addEventListener\s*\(\s*['"]message['"]|onmessage\s*=)/.test(s))err('게임 코드에서 BAS2 메시지 직접 처리 금지');
 if(/<script\b[^>]*\bsrc\s*=|<link\b[^>]*\brel\s*=\s*["']?stylesheet\b|<base\b/i.test(s))err('외부 스크립트/스타일/BASE 금지');
 for(const m of s.matchAll(/<(?:img|audio|video|source|track|iframe|embed|object)\b[^>]*?\b(?:src|poster|data)\s*=\s*(['"])(.*?)\1/gi)){
   if(m[2]&&!/^(data:|#)/i.test(m[2]))err('독립 실행 에셋은 data URI 필요: '+m[2].slice(0,100));
 }
}
export async function readManifest(dir){const p=JSON.parse(await readFile(join(dir,'game.json'),'utf8'));validateManifest(p);
 if(p.entry!==undefined&&p.entry!=='index.html')err('entry는 index.html만 허용');
 return p;
}
export async function build(source,out,{fixture=false}={}){
 const dir=await realpath(source),target=resolve(out);if(dir===target)err('소스 폴더와 출력 폴더 분리 필수');
 const m=await readManifest(dir);
 const t=await readFile(join(dir,'index.template.html'),'utf8');
 if(!once(t,'<!-- BA_CASE_RUNTIME -->')||!once(t,'<!-- BA_CASE_MANIFEST -->')||t.indexOf('<!-- BA_CASE_RUNTIME -->')>t.indexOf('BAS2Case.attach(')||t.indexOf('<!-- BA_CASE_MANIFEST -->')>t.indexOf('BAS2Case.attach('))err('두 표준 삽입 지점을 attach 이전에 정확히 한 번씩 배치');
 staticSource(t);
 await mkdir(target,{recursive:true});
 if((await readdir(target)).length)err('출력 폴더가 비어 있어야 합니다. 새 폴더를 사용하세요.');
 const html=t.replace('<!-- BA_CASE_RUNTIME -->',()=>runtimeTag).replace('<!-- BA_CASE_MANIFEST -->',()=>manifestTag(m));
 await writeFile(join(target,'index.html'),html,'utf8');
 await writeFile(join(target,'game.json'),JSON.stringify(m,null,2)+'\n','utf8');
 // Copy only archive-facing, declared assets and handoff. Never copy test source into deployment.
 for(const name of [m.cover,m.spine,m.bgm].filter(Boolean)){
   const p=await relativeFile(dir,name);await mkdir(resolve(target,name,'..'),{recursive:true});await writeFile(join(target,name),await readFile(p));
 }
 const handoff=join(dir,m.id+'-HANDOFF.md');
 try{const b=await readFile(handoff);await writeFile(join(target,m.id+'-HANDOFF.md'),b);}catch(e){if(e.code!=='ENOENT')throw e;}
 return verifyStatic(target,{fixture});
}
export async function verifyStatic(dir,{fixture=false}={}){
 const root=await realpath(dir),m=await readManifest(root);
 const html=await readFile(join(root,'index.html'),'utf8');
 if(!once(html,runtimeTag)||!once(html,manifestTag(m)))err('케이스 바이트 또는 매니페스트 불일치. 공식 build 사용');
 const source=html.replace(runtimeTag,'').replace(manifestTag(m),'');
 if(/\bid\s*=\s*["']ba-case-(?:runtime|manifest)["']/i.test(source))err('케이스/매니페스트 중복');
 staticSource(source);
 if(!fixture){
   const cover=await relativeFile(root,m.cover),spine=await relativeFile(root,m.spine);
   if(cover===spine||imageDims(await readFile(cover)).join('x')!=='1024x1024'||imageDims(await readFile(spine)).join('x')!=='256x1024')err('커버 1024×1024 / 책등 256×1024 불일치');
   if(typeof m.bgm!=='string')err('전용 BGM 매니페스트 경로 필수');
   await relativeFile(root,m.bgm);
   await relativeFile(root,m.id+'-HANDOFF.md');
 }
 const hashes={};
 for(const file of ['index.html','game.json',...(!fixture?[m.cover,m.spine,m.bgm,m.id+'-HANDOFF.md']:[])])hashes[file]=sha256(await readFile(await relativeFile(root,file)));
 return {fileHashes:hashes,caseVersion:VERSION,caseSha256:runtimeSha,gameId:m.id,gameVersion:m.version,uiRevision:m.uiRevision,indexSha256:sha256(Buffer.from(html)),manifestSha256:sha256(await readFile(join(root,'game.json'))),counts:m.supportedPlayers,leaguePlayers:m.leaguePlayers,modes:m.modes,onlineBots:m.onlineBots,networkVariant:m.networkVariant??null};
}
export async function verifyReport(dir,path){
 const expected=await verifyStatic(dir),r=JSON.parse(await readFile(path,'utf8'));
 for(const [k,v] of Object.entries(expected))if(JSON.stringify(r.identity?.[k])!==JSON.stringify(v))err('검증 리포트가 현재 패키지와 불일치: '+k);
 if(r.status!=='pass'||r.runner!=='bas2-case-browser-v1'||!Array.isArray(r.checks)||!r.checks.length||r.checks.some(x=>x.status!=='pass'))err('브라우저 검증 실패/미실행');
 for(const name of requiredChecks(expected))if(!r.checks.some(c=>c.name===name))err('필수 검증 누락: '+name);
 return expected;
}
export function requiredChecks(m){
 const out=['standalone'];
 for(const n of m.leaguePlayers)for(const seed of [44,77])out.push('auto:'+n+':'+seed);
 for(const n of m.counts){
   if(n===1&&!m.modes.includes('solo')&&!m.modes.includes('coop'))continue;
   if(n>1&&!m.modes.includes('competitive')&&!m.modes.includes('coop'))continue;
   const variants=m.modes.filter(v=>['competitive','solo','coop'].includes(v)&&(v==='solo'?n===1:v==='competitive'?n>=2:true));
   for(const v of variants)out.push('play:'+v+':'+n);
 }
 if(m.modes.includes('multiplayer'))for(const n of m.counts.filter(x=>x>=2))for(let h=2;h<=Math.min(4,n);h++)if(h===n||m.onlineBots)out.push('online:'+n+':'+h);
 for(const vp of ['390x844','750x1200','1200x750'])out.push('viewport:'+vp);
 return out;
}
