// Selective import: standalone copy of the S1 streaming image reader (no runtime SDK calls).
const IMAGES_FORMAT='boardarchive-images';
export async function scanImageBackup(file,{onImage=async()=>{},onFonts=async()=>{},onProgress=()=>{}}={}){
 const reader=file.stream().getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let buf='',pos=0,ended=false,bytes=0,count=0,format=null,schema=null,hasData=false,hasPortraits=false;
 const bad=()=>new Error('이미지 백업 JSON이 손상되었거나 끝까지 다운로드되지 않았어요.');
 async function fill(){
  while(pos>=buf.length&&!ended){
   const {done,value}=await reader.read();
   if(done){ended=true;buf=decoder.decode();pos=0;break;}
   bytes+=value.byteLength;buf=decoder.decode(value,{stream:true});pos=0;onProgress(bytes,file.size,count);
  }
  return pos<buf.length;
 }
 async function peek(){return await fill()?buf[pos]:'';}
 async function ws(){
  while(await fill()){
   const m=/^[\x20\t\r\n]+/.exec(buf.slice(pos));
   if(!m)return;pos+=m[0].length;
  }
 }
 async function expect(ch){await ws();if(await peek()!==ch)throw bad();pos++;}
 // A bounded raw JSON value. Skip long image strings with a regex, retaining
 // escape state and bracket depth across decoder chunks.
 async function raw(){
  await ws();const first=await peek();if(!first)throw bad();
  let depth=0,inString=false,escaped=false,parts=[],len=0,started=false;
  const add=t=>{if(!t)return;len+=t.length;if(len>64*1024*1024)throw new Error('백업 안의 개별 항목이 64MiB보다 커요. 분할 파일을 이용하세요.');parts.push(t);};
  while(await fill()){
   let start=pos;
   while(pos<buf.length){
    if(inString){
     if(escaped){pos++;escaped=false;continue;}
     const re=/["\\]/g;re.lastIndex=pos;const m=re.exec(buf);
     if(!m){pos=buf.length;break;}
     pos=m.index+1;
     if(m[0]==='\\'){escaped=true;continue;}
     inString=false;
     if(depth===0&&first==='"'){add(buf.slice(start,pos));return JSON.parse(parts.join(''));}
     continue;
    }
    const ch=buf[pos];
    if(ch==='"'){inString=true;started=true;pos++;continue;}
    if(ch==='{'||ch==='['){depth++;started=true;pos++;continue;}
    if(ch==='}'||ch===']'){
     if(depth===0)break;
     depth--;pos++;
     if(depth===0){add(buf.slice(start,pos));return JSON.parse(parts.join(''));}
     continue;
    }
    if(depth===0&&(ch===','||/\s/.test(ch)))break;
    started=true;pos++;
   }
   add(buf.slice(start,pos));
   if(pos<buf.length)break;
  }
  if(!started||inString||depth!==0||!len)throw bad();
  return JSON.parse(parts.join(''));
 }
 async function object(each){
  await expect('{');await ws();if(await peek()==='}'){pos++;return;}
  const seen=new Set();
  for(;;){
   await ws();if(await peek()!=='"')throw bad();
   const key=await raw();if(seen.has(key))throw new Error('백업에 중복된 항목 키가 있어요: '+key);seen.add(key);
   await expect(':');await each(key);await ws();const ch=await peek();pos++;
   if(ch==='}')return;if(ch!==',')throw bad();
  }
 }
 try{
  await object(async key=>{
   if(key==='format'){format=await raw();if(format!==IMAGES_FORMAT)throw new Error('대용량 가져오기는 이미지 백업 JSON(boardarchive-images)을 지원해요.');}
   else if(key==='schemaVersion'){schema=await raw();if(schema!==1)throw new Error('지원하지 않는 이미지 백업 버전이에요.');}
   else if(key==='data'){
    hasData=true;await object(async k=>{
     if(k==='portraits'){
      hasPortraits=true;await object(async id=>{const value=await raw();count++;await onImage(id,value);});
     }else if(k==='fonts'){await onFonts(await raw());}
     else await raw();
    });
   }else await raw();
  });
  await ws();if(await peek()!==''||format!==IMAGES_FORMAT||schema!==1||!hasData||!hasPortraits)throw bad();
  onProgress(file.size,file.size,count);
  return count;
 }catch(e){if(e instanceof SyntaxError)throw bad();throw e;}
 finally{try{await reader.cancel();}catch{}reader.releaseLock();}
}
