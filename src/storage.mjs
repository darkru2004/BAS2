const DB='board-archive-s2',VERSION=1;
export const initialState=()=>({version:1,settings:{favorites:[],hidden:[],recent:{},lastBackup:null},records:[],pending:[],seasons:[]});
let dbPromise;
function db(){return dbPromise??=new Promise((resolve,reject)=>{const req=indexedDB.open(DB,VERSION);req.onupgradeneeded=()=>{const d=req.result;for(const n of ['state','portraits'])if(!d.objectStoreNames.contains(n))d.createObjectStore(n);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('다른 탭의 아카이브를 닫아 주세요.'));});}
async function transact(store,mode,run){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(store,mode);let value,failed;const set=v=>value=v;const fail=e=>{failed=e;try{t.abort();}catch{}};t.oncomplete=()=>resolve(value);t.onerror=()=>reject(failed||t.error||Error('저장 오류'));t.onabort=()=>reject(failed||t.error||Error('저장이 중단됐습니다.'));try{run(t.objectStore(store),set,fail);}catch(e){fail(e);}});}
export function readState(){return transact('state','readonly',(s,set)=>{const r=s.get('main');r.onsuccess=()=>set(r.result||initialState());});}
export function mutate(fn){return transact('state','readwrite',(s,set,fail)=>{const r=s.get('main');r.onsuccess=()=>{try{const state=r.result||initialState();fn(state);s.put(state,'main');set(state);}catch(e){fail(e);}};});}
export function portraits(){return transact('portraits','readonly',(s,set)=>{const keys=s.getAllKeys(),values=s.getAll();values.onsuccess=()=>set(new Map(keys.result.map((k,i)=>[k,values.result[i]])));});}
export function savePortraits(map){return transact('portraits','readwrite',(s,set)=>{for(const [k,v] of map)s.put(v,k);set(map.size);});}
export function removePortrait(id){return transact('portraits','readwrite',s=>s.delete(id));}
export function exportBackup(state){return {format:'boardarchive-s2',version:1,exportedAt:new Date().toISOString(),data:state};}
function checkedBackup(x){
 if(x?.format!=='boardarchive-s2'||x.version!==1||x.data?.version!==1)throw Error('S2 백업 파일 형식이 아닙니다.');
 const d=x.data;if(!Array.isArray(d.records)||!Array.isArray(d.pending)||!Array.isArray(d.seasons)||!d.settings||!Array.isArray(d.settings.favorites)||!Array.isArray(d.settings.hidden)||typeof d.settings.recent!=='object'||!d.settings.recent)throw Error('백업 자료가 손상됐습니다.');
 if([...d.records,...d.pending,...d.seasons].some(r=>!r||typeof r.id!=='string'||typeof r.gameId!=='string'))throw Error('백업의 경기/시즌 ID가 올바르지 않습니다.');
 // A backup is intentionally not permitted to overwrite records by silently changing an existing ID.
 for(const arr of [d.records,d.pending,d.seasons])if(new Set(arr.map(x=>x.id)).size!==arr.length)throw Error('중복 ID가 포함된 백업입니다.');
 return d;
}
export function mergeBackup(current,backup){
 const d=checkedBackup(backup);const merge=(a,b)=>{let m=new Map(a.map(x=>[x.id,x]));for(const v of b){if(m.has(v.id)&&JSON.stringify(m.get(v.id))!==JSON.stringify(v))throw Error('동일 ID의 서로 다른 자료가 있습니다. 기존 데이터는 유지됩니다: '+v.id);m.set(v.id,v);}return [...m.values()];};
 const mergeSeasons=(a,b)=>{let m=new Map(a.map(x=>[x.id,x]));for(const v of b){const old=m.get(v.id);if(!old||JSON.stringify(old)===JSON.stringify(v)){m.set(v.id,v);continue;}if(old.gameVersion!==v.gameVersion||old.seed!==v.seed||old.n!==v.n||JSON.stringify(old.order)!==JSON.stringify(v.order))throw Error('서로 다른 시즌 정보입니다. 기존 데이터는 유지됩니다.');const known=new Map(old.matches.map(x=>[x.id,x]));for(const x of v.matches){const y=known.get(x.id);if(y&&(JSON.stringify(x.ids)!==JSON.stringify(y.ids)||(x.result&&y.result&&JSON.stringify(x.result)!==JSON.stringify(y.result))))throw Error('서로 다른 시즌 경기 결과입니다. 기존 데이터는 유지됩니다.');}const count=x=>x.matches.filter(m=>m.result).length;const newer=count(v)>count(old)?v:old,older=newer===v?old:v;const have=new Map(newer.matches.map(m=>[m.id,m]));if(older.matches.some(m=>m.result&&!have.get(m.id)?.result))throw Error('서로 갈라진 시즌 백업입니다. 기존 데이터는 유지됩니다.');m.set(v.id,newer);}return [...m.values()];};
 const records=merge(current.records,d.records),seasons=mergeSeasons(current.seasons,d.seasons),finished=new Set(records.map(r=>r.id));
 const pending=merge(current.pending.filter(m=>!finished.has(m.id)),d.pending.filter(m=>!finished.has(m.id)));
 const recent={...current.settings.recent};for(const [k,v] of Object.entries(d.settings.recent)){if(typeof v==='string'&&(!recent[k]||recent[k]<v))recent[k]=v;}
 return {...current,records,seasons,pending,settings:{...current.settings,favorites:[...new Set([...current.settings.favorites,...d.settings.favorites])],hidden:[...new Set([...current.settings.hidden,...d.settings.hidden])],recent,lastBackup:new Date().toISOString()}};
}
