import {networkCounts,readInvite} from './network.mjs?v=__BAS2_BUILD__';
import {openLobby,probe} from './network-ui.mjs?v=__BAS2_BUILD__';
import {normalizeResult as normalizeNetworkResult,HUMAN,TRAITS,uid,shuffle,rng,validateCharacters,validImage,catalogEntry,makeMatch,createSeason,regularStandings,pendingRound,stageName,standings,acceptLeague,label as originalLabel,normalizeProfile,gameFrameURL,gameOptionSpecs,gameOptionValues,validateBggMap,weightTier,playerRecSummary,bggFitForCount,bggUrl} from './core.mjs?v=__BAS2_BUILD__';
import {readState,mutate,exportBackup,mergeBackup,initialState} from './storage.mjs?v=__BAS2_BUILD__';
import {connectGame} from './connection.mjs?v=__BAS2_BUILD__';
import {initPwa,mountPwaSettings} from './pwa.mjs?v=__BAS2_BUILD__';
const $=s=>document.querySelector(s),main=$('#main'),modal=$('#modal'),mb=$('#modal-body');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeColor=x=>/^#[a-f0-9]{6}$/i.test(x||'')?x:'#69594b';
const titles={library:'라이브러리',characters:'캐릭터',league:'리그',records:'기록'};
const moods=[['neutral','기본'],['happy','기쁨'],['thinking','고민'],['surprised','놀람'],['defeated','패배']];
let artIndex={ids:[],framing:{}},artPacks=new Map(),artObserver;
let state=initialState(),characters=[],games=[],bggMap={},catalogError='',characterError='',storageError='',tab='library',libQuery='',libFilter='all',libSort='title',libPlayers='all',charQuery='',charSort='default',recordFilter='personal',seasonId=null,activeController=null,autoController=null,toastTimer;
const myProfile=()=>normalizeProfile(state.settings.profile);
const humanPlayer=()=>({id:HUMAN,profile:myProfile()});
const label=(s,id)=>id===HUMAN?(s.humanName||myProfile().name):originalLabel(s,id);
const gameOf=id=>games.find(g=>g.id===id);
const bggOf=id=>bggMap[id]||null;
const charOf=id=>characters.find(c=>c.id===id);
const seasonOf=id=>state.seasons.find(s=>s.id===id);
const stamp=x=>{try{return new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(x));}catch{return '—';}};
const num=x=>Number.isInteger(x)?x:Number(x).toFixed(1);
function bggStripHtml(g,compact=false){
 const b=bggOf(g?.id);if(!b)return '';
 const hasScore=b.rating!=null,hasWeight=b.weight!=null,rec=playerRecSummary(b,g.supportedPlayers||[]);
 if(!hasScore&&!hasWeight&&!rec&&!b.note)return '';
 const url=bggUrl(b),tier=weightTier(b.weight);
 const chips=[];
 if(hasScore)chips.push('<span class="bgg-chip bgg-rating" title="BoardGameGeek 평균 평점'+(b.rank?' · 전체 #'+b.rank:'')+'">★ <b>'+b.rating.toFixed(b.rating*10%1?2:1)+'</b>'+(b.rank&&!compact?'<small>#'+b.rank+'</small>':'')+'</span>');
 if(hasWeight)chips.push('<span class="bgg-chip bgg-weight" title="BoardGameGeek 난이도(웨이트 1–5)">웨이트 <b>'+b.weight.toFixed(2)+'</b>'+(tier?'<small>'+esc(tier)+'</small>':'')+'</span>');
 if(rec)chips.push('<span class="bgg-chip bgg-players" title="BoardGameGeek 인원 추천 투표">'+esc(rec)+'</span>');
 const meta='<div class="bgg-row">'+chips.join('')+(url?'<a class="bgg-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="BoardGameGeek 페이지 열기">BGG↗</a>':'')+'</div>';
 const note=b.note?'<p class="bgg-note">'+esc(b.note)+(b.updatedAt?' · '+esc(b.updatedAt)+' 기준':'')+'</p>':(b.updatedAt&&!compact?'<p class="bgg-note">BGG '+esc(b.updatedAt)+' 기준</p>':'');
 return '<div class="bgg-strip'+(compact?' bgg-compact':'')+'">'+meta+note+'</div>';
}
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),4200);}
function page(title,count='',action=''){return '<section class="page-title"><div class="title-left"><h1>'+esc(title)+'</h1>'+(count?'<span class="count">'+esc(count)+'</span>':'')+'</div>'+action+'</section>';}
function empty(title,desc,action=''){return '<section class="empty"><span class="empty-mark" aria-hidden="true"></span><h2>'+esc(title)+'</h2><p class="muted">'+esc(desc)+'</p>'+action+'</section>';}
function btn(text,attrs='',primary=false){return '<button '+attrs+(primary?' class="primary"':'')+'>'+esc(text)+'</button>';}
function cancelModal(){if(modal.open)modal.close();}
function showModal(title,body){mb.innerHTML='<header class="modalhead"><h2>'+esc(title)+'</h2><button class="bare" data-close aria-label="닫기"></button></header>'+body;mb.querySelector('[data-close]').onclick=cancelModal;if(!modal.open)modal.showModal();}
function selection(id,options,value){return '<select id="'+id+'">'+options.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(v)===String(value)?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select>';}
function update(fn){if(storageError)return Promise.reject(Error(storageError));return mutate(fn).then(x=>{state=x;return x;});}
function render(keepFocus=false){const old=keepFocus?document.activeElement?.id:null;const pos=keepFocus&&document.activeElement?.tagName==='INPUT'?document.activeElement.selectionStart:null;
 document.body.dataset.archiveTab=tab;
 document.querySelectorAll('[data-tab]').forEach(a=>a.dataset.tab===tab?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 if(tab!=='characters')artObserver?.disconnect();
 if(tab==='library')renderLibrary();else if(tab==='characters')renderCharacters();else if(tab==='league')renderLeague();else renderRecords();
 if(storageError)main.insertAdjacentHTML('afterbegin','<p class="panel form-error">'+esc(storageError)+'</p>');
 if(old&&document.getElementById(old)){const input=document.getElementById(old);input.focus();try{if(pos!==null)input.setSelectionRange(pos,pos);}catch{}}
}
function nav(){const h=location.hash.slice(1);tab=titles[h]?h:'library';closeLibraryPicker();cancelModal();render();window.scrollTo(0,0);}
function localEntry(g){return g?.localEntry?new URL(g.localEntry,location.href).href:g?.entry;}
async function fetchJSON(url){const r=await fetch(url);if(!r.ok)throw Error('파일을 읽을 수 없습니다: '+url);return r.json();}
async function init(){
 try{state=await readState();}catch(e){storageError='기기 저장소 연결 실패. 저장과 경기 실행을 제한합니다. '+e.message;}
 const [c,g,a,bg]=await Promise.allSettled([fetchJSON('data/characters.json'),fetchJSON('data/games.json'),fetchJSON('data/character-art/index.json'),fetchJSON('data/bgg.json')]);
 if(a.status==='fulfilled'&&Array.isArray(a.value?.ids))artIndex={ids:a.value.ids.filter(id=>/^[a-z0-9-]+$/.test(id)),framing:a.value.framing||{}};
 if(c.status==='fulfilled'){characters=validateCharacters(c.value);if(!characters.length)characterError='유효한 캐릭터 데이터가 없습니다.';}else characterError='캐릭터 목록 연결 실패.';
 if(g.status==='fulfilled'){const seen=new Set();games=(g.value?.games||[]).map(x=>catalogEntry(x,location.href)).filter(x=>x&&!seen.has(x.id)&&seen.add(x.id));}else catalogError='게임 목록 연결 실패. 다시 불러와 주세요.';
 if(bg.status==='fulfilled')bggMap=validateBggMap(bg.value);
 nav();
 const invitation=readInvite(location.href);if(invitation){const u=new URL(location.href);u.searchParams.delete('online');u.searchParams.delete('game');history.replaceState(null,'',u.href);const g=invitation.id===probe.id?probe:gameOf(invitation.id);if(g&&networkCounts(g).length)showNetwork(g,invitation.code);else toast('해당 온라인 게임을 찾을 수 없습니다.');}
}
// The spine is its own narrow side panel, not a stretched or cropped front cover.
const spinePalette=['#423c6b','#254553','#653c36','#3c583e','#694b28','#424b66','#733c46','#385456','#64583c','#3c3b48','#55436b','#41523e'];
function spineTone(g){let n=0;for(const x of g.id)n=(Math.imul(n,31)+x.charCodeAt(0))>>>0;return /^#[0-9a-f]{6}$/i.test(g.spineColor||'')?g.spineColor:spinePalette[n%spinePalette.length];}
function spineLabel(g){return (g.spine?'<img class="spine-art" decoding="async" loading="lazy" src="'+esc(g.spine)+'" alt=""><span hidden class="spine-title">':'<span class="spine-title">')+esc(g.nameKo)+'</span>';}
function mountSpineImages(root){root.querySelectorAll('.spine-art').forEach(img=>{const parent=img.parentElement;parent.classList.add('has-spine-art');const failed=()=>{img.hidden=true;img.nextElementSibling.hidden=false;parent.classList.remove('has-spine-art');};img.addEventListener('error',failed,{once:true});if(img.complete&&!img.naturalWidth)failed();});}
function coverImage(g){return '<img loading="lazy" decoding="async" style="transform:scale('+Math.max(1,Math.min(1.4,Number(g.coverScale)||1))+')" src="'+esc(g.cover)+'" alt="'+esc(g.nameKo)+' 게임 박스"><span hidden class="cover-fallback">'+esc(g.nameKo)+'</span>';}
function mountCoverImages(root){root.querySelectorAll('.cover-image img').forEach(img=>{const failed=()=>{img.hidden=true;img.nextElementSibling.hidden=false;};img.addEventListener('error',failed,{once:true});if(img.complete&&!img.naturalWidth)failed();});}
const libraryPicker=$('#library-picker'),libraryPickerBody=$('#library-picker-body');
let pickedSource=null,pickedId=null,pickerDirty=false;
function closeLibraryPicker(){if(libraryPicker.open)libraryPicker.close();}
libraryPicker.addEventListener('close',()=>{
 pickedSource?.classList.remove('is-pulled');
 const id=pickedId,dirty=pickerDirty; pickedSource=null;pickedId=null;pickerDirty=false;
 if(dirty&&tab==='library'){render();if(!modal.open)main.querySelector('[data-game="'+id+'"]')?.focus({preventScroll:true});}
});
libraryPicker.addEventListener('click',e=>{if(e.target===libraryPicker||e.target===libraryPickerBody)closeLibraryPicker();});
function openLibraryPicker(g,source){
 if(!g||!source||libraryPicker.open)return;
 const rect=source.getBoundingClientRect(),isSpine=source.classList.contains('library-spine');
 const hidden=state.settings.hidden.includes(g.id),fav=state.settings.favorites.includes(g.id);
 const counts=g.supportedPlayers,people=counts.length===1?counts[0]+'인':counts[0]+'–'+counts.at(-1)+'인';
 pickedSource=source;pickedId=g.id;pickerDirty=false;
 libraryPickerBody.innerHTML='<div class="library-choice" role="document"><div class="library-pull-art"><div class="library-pull-box" style="--spine-color:'+spineTone(g)+'"><div class="library-pull-front cover-image">'+coverImage(g)+'</div><div class="library-pull-side" aria-hidden="true">'+spineLabel(g)+'</div></div></div><section class="library-choice-panel"><button type="button" class="library-choice-close bare" data-picker-close aria-label="닫기"></button><div class="library-choice-info"><h2 id="library-picked-title">'+esc(g.nameKo)+'</h2><p class="muted">'+esc(people)+(g.nameEn?' · '+esc(g.nameEn):'')+(g.launchMode==='standalone'?' · 로컬 전용':'')+'</p>'+bggStripHtml(g)+'</div><button class="primary library-play" id="library-play" type="button">게임 시작</button><div class="library-choice-actions"><button data-picker-fav data-fav="'+esc(g.id)+'" aria-pressed="'+fav+'">'+'즐겨찾기'+'</button><button data-picker-direct>독립 실행</button><button data-picker-hide>'+ (hidden?'다시 표시':'숨기기')+'</button></div></section></div>';
 libraryPicker.showModal();source.classList.add('is-pulled');mountCoverImages(libraryPickerBody);mountSpineImages(libraryPickerBody);
 const box=libraryPickerBody.querySelector('.library-pull-box'),target=box.getBoundingClientRect();
 if(box.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  const dx=rect.left+rect.width/2-target.left-target.width/2,dy=rect.top+rect.height/2-target.top-target.height/2;
  const scale=Math.max(.25,Math.min(1,rect.height/target.height));
  box.animate([{transform:'translate3d('+dx+'px,'+dy+'px,0) scale('+scale+') rotateY('+(isSpine?90:0)+'deg)'},{transform:'translate3d('+dx*.28+'px,'+dy*.28+'px,30px) scale(.91) rotateY('+(isSpine?38:0)+'deg)',offset:.58},{transform:'translate3d(0,0,0) scale(1) rotateY(0deg)'}],{duration:420,easing:'cubic-bezier(.18,.7,.22,1)'});
 }
 libraryPickerBody.querySelector('[data-picker-close]').onclick=closeLibraryPicker;
 $('#library-play').onclick=()=>{closeLibraryPicker();openGame(g);};
 libraryPickerBody.querySelector('[data-picker-direct]').onclick=()=>{window.open(gameFrameURL(localEntry(g),g.uiRevision,g.version),'_blank','noopener');};
 libraryPickerBody.querySelector('[data-picker-fav]').onclick=async e=>{const b=e.currentTarget;try{await update(s=>{const set=new Set(s.settings.favorites);set.has(g.id)?set.delete(g.id):set.add(g.id);s.settings.favorites=[...set];});pickerDirty=true;const selected=state.settings.favorites.includes(g.id);b.setAttribute('aria-pressed',String(selected));b.textContent='즐겨찾기';if(!libraryPicker.open){pickerDirty=false;render();}}catch(e){toast(e.message);}};
 libraryPickerBody.querySelector('[data-picker-hide]').onclick=async()=>{try{await update(s=>{const set=new Set(s.settings.hidden);set.has(g.id)?set.delete(g.id):set.add(g.id);s.settings.hidden=[...set];});pickerDirty=true;if(libraryPicker.open)closeLibraryPicker();else{pickerDirty=false;render();}}catch(e){toast(e.message);}};
}
function renderLibrary(){
 const hidden=new Set(state.settings.hidden),fav=new Set(state.settings.favorites),q=libQuery.trim().toLowerCase();
 const selectedCount=libPlayers==='all'?null:Number(libPlayers);
 const fitRank=g=>{const f=selectedCount?bggFitForCount(bggOf(g.id),selectedCount):null;return f==='best'?0:f==='rec'?1:f==='ok'?2:3;};
 let list=games.filter(g=>(libFilter==='hidden'?hidden.has(g.id):!hidden.has(g.id))&&(libFilter!=='favorites'||fav.has(g.id))&&(libFilter!=='recent'||state.settings.recent[g.id])&&(libPlayers==='all'||g.supportedPlayers.includes(selectedCount))&&(!q||(g.nameKo+' '+g.nameEn+' '+g.id).toLowerCase().includes(q)));
 if(libSort==='recent'||libFilter==='recent')list.sort((a,b)=>(state.settings.recent[b.id]||'').localeCompare(state.settings.recent[a.id]||'')||a.nameKo.localeCompare(b.nameKo,'ko'));
 else if(libSort==='name')list.sort((a,b)=>a.nameKo.localeCompare(b.nameKo,'ko'));
 else if(libSort==='rating')list.sort((a,b)=>(bggOf(b.id)?.rating??-1)-(bggOf(a.id)?.rating??-1)||a.nameKo.localeCompare(b.nameKo,'ko'));
 else if(libSort==='weight-asc')list.sort((a,b)=>(bggOf(a.id)?.weight??99)-(bggOf(b.id)?.weight??99)||a.nameKo.localeCompare(b.nameKo,'ko'));
 else if(libSort==='weight-desc')list.sort((a,b)=>(bggOf(b.id)?.weight??-1)-(bggOf(a.id)?.weight??-1)||a.nameKo.localeCompare(b.nameKo,'ko'));
 else if(libSort==='best')list.sort((a,b)=>fitRank(a)-fitRank(b)||(bggOf(b.id)?.rating??-1)-(bggOf(a.id)?.rating??-1)||a.nameKo.localeCompare(b.nameKo,'ko'));
 const fitAttr=g=>{if(!selectedCount)return '';const f=bggFitForCount(bggOf(g.id),selectedCount);return f==='best'||f==='rec'?' data-bgg-fit="'+f+'"':'';};
 const spineTitle=g=>{const b=bggOf(g.id);if(!b)return g.nameKo;const parts=[g.nameKo];if(b.rating!=null)parts.push('★'+b.rating.toFixed(1));if(b.weight!=null)parts.push('W'+b.weight.toFixed(2));const rec=playerRecSummary(b,g.supportedPlayers||[]);if(rec)parts.push(rec);return parts.join(' · ');};
 const filterHtml=[['all','전체'],['favorites','즐겨찾기'],['recent','최근 플레이'],['hidden','숨김']].map(([v,t])=>'<button class="filter '+(libFilter===v?'selected':'')+'" data-filter="'+v+'">'+t+'</button>').join('');
 const favoriteList=list.filter(g=>fav.has(g.id)),playerChoices=[['all','전체 인원'],...[...new Set(games.flatMap(g=>g.supportedPlayers))].sort((a,b)=>a-b).map(n=>[String(n),n+'인'])];
 const hasFitLegend=selectedCount&&list.some(g=>['best','rec'].includes(bggFitForCount(bggOf(g.id),selectedCount)));
 const legend=hasFitLegend?'<p class="bgg-legend" aria-hidden="true"><span><i class="dot-best"></i>'+selectedCount+'인 베스트</span><span><i class="dot-rec"></i>'+selectedCount+'인 추천</span></p>':'';
 const favorites=(libFilter==='all'&&!q||libFilter==='favorites')&&favoriteList.length?'<section class="library-shelf-group favorites-shelf"><header class="shelf-heading"><h2 class="favorite-heading">즐겨찾기</h2><span>'+favoriteList.length+'개</span></header><div class="face-shelf">'+favoriteList.map(g=>'<article class="game-card face-slot"'+fitAttr(g)+'><button type="button" class="shelf-face cover-image" data-game="'+esc(g.id)+'" aria-label="'+esc(g.nameKo)+' 선택">'+coverImage(g)+'</button></article>').join('')+'</div><div class="wood-plank" aria-hidden="true"></div></section>':'';
 const spines=libFilter==='favorites'?'':'<section class="library-shelf-group spine-shelf"><header class="shelf-heading"><h2>'+({all:'전체 게임',recent:'최근 플레이',hidden:'숨긴 게임'}[libFilter]||'전체 게임')+'</h2><span>'+list.length+'개</span></header><div class="spine-grid">'+list.map(g=>'<article class="game-card spine-slot"'+fitAttr(g)+'><button type="button" class="library-spine" style="--spine-color:'+spineTone(g)+'" data-game="'+esc(g.id)+'" aria-label="'+esc(g.nameKo)+' 선택" title="'+esc(spineTitle(g))+'">'+spineLabel(g)+'</button></article>').join('')+'</div></section>';
 const sortChoices=[['title','등록 순'],['name','이름 순'],['recent','최근 실행'],['rating','평점 순'],['weight-asc','쉬운 순'],['weight-desc','무거운 순'],...(selectedCount?[['best',selectedCount+'인 추천']]:[])];
 const sortValue=sortChoices.some(([v])=>v===libSort)?libSort:'title';
 main.innerHTML='<div class="library-page">'+page('라이브러리',games.filter(g=>!hidden.has(g.id)).length+'개 게임')+'<div class="library-search-row"><div class="search"><input id="game-search" type="search" aria-label="게임 검색" placeholder="게임 검색" value="'+esc(libQuery)+'"></div>'+selection('game-players',playerChoices,libPlayers)+'</div><div class="toolbar"><div class="filters">'+filterHtml+'</div>'+selection('game-sort',sortChoices,sortValue)+'</div>'+legend+
 (catalogError?empty('목록을 읽을 수 없습니다',catalogError,btn('새로고침','id="reload"')):list.length?favorites+spines:empty(games.length?'표시할 게임이 없습니다':'아직 등록된 게임이 없습니다',games.length?'검색 또는 표시 조건을 변경하세요.':'완성된 독립 게임이 등록되면 이곳에서 바로 플레이할 수 있습니다.'))+'</div>';
 $('#game-search').oninput=e=>{libQuery=e.target.value;render(true);};
 $('#game-players').setAttribute('aria-label','플레이 인원');$('#game-players').onchange=e=>{libPlayers=e.target.value;if(libPlayers==='all'&&libSort==='best')libSort='title';render();};
 $('#game-sort').setAttribute('aria-label','게임 정렬');$('#game-sort').onchange=e=>{libSort=e.target.value;render();};
 main.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{libFilter=b.dataset.filter;render();});
 mountCoverImages(main);mountSpineImages(main);
 main.querySelectorAll('[data-game]').forEach(b=>b.onclick=()=>openLibraryPicker(gameOf(b.dataset.game),b));
 const reload=$('#reload');if(reload)reload.onclick=()=>location.reload();
}
async function loadArt(id){
 if(!artIndex.ids.includes(id))return null;
 if(!artPacks.has(id))artPacks.set(id,fetchJSON('data/character-art/'+id+'.json').then(p=>{
   if(p?.id!==id||!p.images||!validImage(p.images.neutral))throw Error('Invalid character art');
   return Object.fromEntries(moods.filter(([m])=>validImage(p.images[m])).map(([m])=>[m,p.images[m]]));
 }).catch(()=>{artPacks.delete(id);return null;}));
 return artPacks.get(id);
}
function portrait(c,cls=''){return '<div class="portrait '+cls+'" data-portrait="'+esc(c.id)+'" data-mood="neutral" style="--avatar-color:'+safeColor(c.color)+'"><span class="initial">'+esc(c.initial||c.name.slice(0,1))+'</span><span class="level">Lv.'+c.skill+'</span></div>';}
// Preserve the original asset; legacy supplied anchors are applied only during display.
const framedArt=new Map();
async function displayArt(id,mood,src){
 const anchor=artIndex.framing[id]?.[mood];
 if(!validImage(src)||!anchor||![anchor.x,anchor.y,anchor.zoom].every(Number.isFinite))return src;
 const key=id+':'+mood;
 if(!framedArt.has(key))framedArt.set(key,(async()=>{
   try{
    const im=await new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=reject;image.src=src;});
    const w=im.naturalWidth,h=im.naturalHeight,source=document.createElement('canvas');source.width=w;source.height=h;
    const ctx=source.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);const rgba=ctx.getImageData(0,0,w,h).data;
    let left=w,right=-1,top=h,bottom=-1;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(rgba[(y*w+x)*4+3]>=32){
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    if(bottom<0){left=0;right=w-1;top=0;bottom=h-1;}
    // Match the newer 3:4 artwork: fill the card to its bottom, keep the face near
    // the upper two fifths, and cap zoom so hats, hair and long ears remain visible.
    // All measurements are based on the supplied eye anchor and the original alpha bounds.
    const W=384,H=512,base=H+3,headroom=10;
    const b=bottom+1,eyeY=Math.min(b-1,Math.max(top,anchor.y*h));
    const headLimit=(base-headroom)/Math.max(1,b-top);
    const eyeScale=(base-H*.39)/Math.max(1,b-eyeY)*anchor.zoom;
    const shoulderScale=W/Math.max(1,right-left+1);
    const scale=Math.max(.01,Math.min(headLimit,Math.max(eyeScale,shoulderScale)));
    const x=W*.5-anchor.x*w*scale,y=base-b*scale;
    const canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;const out=canvas.getContext('2d');out.imageSmoothingQuality='high';out.drawImage(im,x,y,w*scale,h*scale);
    return canvas.toDataURL('image/webp',.9);
   }catch{return src;}
 })());
 return framedArt.get(key);
}
async function paintPortrait(el){
 const id=el.dataset.portrait, mood=el.dataset.mood||'neutral', c=charOf(id);
 if(!c)return;
 const raw=(await loadArt(id))?.[mood];
 const src=await displayArt(id,mood,raw);
 if(!el.isConnected||el.dataset.mood!==mood)return;
 const old=el.querySelector('img'), initial=el.querySelector('.initial');
 if(!validImage(src)){old?.remove();initial.hidden=false;return;}
 const img=document.createElement('img');img.alt=c.name;img.decoding='async';
 img.onload=()=>{if(el.isConnected&&el.dataset.mood===mood&&img.parentNode===el)initial.hidden=true;};
 img.onerror=()=>{if(img.parentNode===el){img.remove();initial.hidden=false;}};
 if(old)old.replaceWith(img);else el.insertBefore(img,el.querySelector('.level'));
 initial.hidden=true;img.src=src;
}
function mountPortraits(root,lazy=false){
 if(lazy){artObserver?.disconnect();if('IntersectionObserver' in window)artObserver=new IntersectionObserver((entries,observer)=>{for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);paintPortrait(e.target);}},{rootMargin:'320px'});}
 for(const el of root.querySelectorAll('[data-portrait]'))if(lazy&&artObserver)artObserver.observe(el);else paintPortrait(el);
}
function renderCharacters(){
 const q=charQuery.trim().toLowerCase();let list=characters.filter(c=>!q||(c.name+' '+c.id).toLowerCase().includes(q));if(charSort==='level')list.sort((a,b)=>b.skill-a.skill||a.name.localeCompare(b.name,'ko'));
 main.innerHTML=page('캐릭터',characters.length+'명')+'<div class="search"><input id="char-search" type="search" placeholder="캐릭터 검색" aria-label="캐릭터 검색" value="'+esc(charQuery)+'"></div><div class="toolbar"><div class="filters">'+[['default','등록 순'],['level','레벨 순']].map(([v,t])=>'<button class="filter '+(v===charSort?'selected':'')+'" data-charsort="'+v+'">'+t+'</button>').join('')+'</div></div>'+
 (characterError?empty('캐릭터 목록 오류',characterError):list.length?'<div class="character-grid">'+list.map(c=>'<button class="character-card" data-character="'+esc(c.id)+'">'+portrait(c)+'<div class="character-meta"><strong>'+esc(c.name)+'</strong><div class="trait-mini" title="공격성 · 모험성 · 인내심 · 심리전">'+TRAITS.map(([k,t])=>'<span class="trait-item trait-'+k+'" aria-label="'+esc(t)+' '+c.traits[k]+'"><i style="--v:'+(c.traits[k]*10)+'%"></i></span>').join('')+'</div></div></button>').join('')+'</div>':empty('검색 결과 없음','다른 이름으로 검색하세요.'));
 $('#char-search').oninput=e=>{charQuery=e.target.value;render(true);};main.querySelectorAll('[data-charsort]').forEach(b=>b.onclick=()=>{charSort=b.dataset.charsort;render();});main.querySelectorAll('[data-character]').forEach(b=>b.onclick=()=>openCharacter(charOf(b.dataset.character)));mountPortraits(main,true);
}
function openCharacter(c){if(!c)return;const rel=(c.relations||[]).map(r=>({...r,name:charOf(r.id)?.name})).filter(r=>r.name);
 showModal(c.name,portrait(c,'detail-portrait')+(artIndex.ids.includes(c.id)?'<div class="expression-tabs" role="group" aria-label="표정 선택">'+moods.map(([m,t])=>'<button data-expression="'+m+'" aria-pressed="'+(m==='neutral')+'">'+t+'</button>').join('')+'</div>':'')+'<div style="margin-top:14px">'+TRAITS.map(([k,t])=>'<div class="trait-row"><span>'+t+'</span><div class="progress"><i style="width:'+c.traits[k]*10+'%"></i></div><b>'+c.traits[k]+'</b></div>').join('')+'</div>'+
 (c.bio?'<p class="muted">'+esc(c.bio)+'</p>':'')+(rel.length?'<p class="subheading">관계: '+rel.map(r=>esc(r.name)+' ('+esc(({ally:'동맹',friend:'친구',rival:'라이벌'})[r.type]||r.type)+')').join(' · ')+'</p>':'')+
 '<h3 style="margin-top:14px">대사</h3>'+((c.lines?.start||[]).slice(0,2).map(t=>'<p class="quote">'+esc(t)+'</p>').join('')||'<p class="muted">등록된 대사 없음</p>'));
 mountPortraits(mb);mb.querySelectorAll('[data-expression]').forEach(b=>b.onclick=()=>{const el=mb.querySelector('[data-portrait]');el.dataset.mood=b.dataset.expression;mb.querySelectorAll('[data-expression]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));paintPortrait(el);});
}
function addPortrait(c){return {...c,portrait:null};}
async function liveMatch(m){
 return {...m,entry:localEntry(gameOf(m.gameId))||m.entry,players:await Promise.all(m.players.map(async p=>{
  if(p.type==='human')return {...p,profile:normalizeProfile(p.profile||state.settings.profile)};
  if(!p.character)return p;
  // Headless automatic matches need identity and skill, not image payloads.
  if(m.mode==='auto')return {...p,character:{...p.character,portrait:null}};
  const id=p.character.id,images=await loadArt(id);
  const expressions=images?Object.fromEntries(await Promise.all(Object.entries(images).map(async ([m,src])=>[m,await displayArt(id,m,src)]))):null;
  const portrait=expressions?.neutral||null;
  return {...p,character:{...p.character,portrait,...(expressions?{expressions:{...expressions,neutral:portrait}}:{})}};
 }))};
}
function openGame(g){if(!g)return;if(g.launchMode==='standalone'){void runStandalone(g);return;}const counts=g.supportedPlayers;let kind=g.modes.includes('competitive')?'competitive':g.modes.includes('coop')?'coop':'solo';let count=kind==='solo'?1:(counts.includes(4)?4:counts[0]);let picked=[],gameOptions=gameOptionValues(g),seatChoice='random';
 const saved=state.pending.filter(m=>!m.seasonId&&m.gameId===g.id);
 const availableKinds=g.modes.filter(v=>['competitive','coop','solo'].includes(v));
 function form(){
  const usable=counts.filter(n=>kind==='solo'?n===1:kind==='competitive'?n>=2:true);if(!usable.includes(count))count=usable[0];
  if(seatChoice!=='random'&&Number(seatChoice)>=count)seatChoice='random';
  while(picked.length<count-1){const id=shuffle(characters.filter(c=>!picked.includes(c.id)),rng((Math.random()*2**32)>>>0))[0]?.id;if(!id)break;picked.push(id);}picked=picked.slice(0,count-1);
  const bgg=bggOf(g.id);
  const countLabel=n=>{const f=bggFitForCount(bgg,n);return n+'인'+(f==='best'?' ★ 베스트':f==='rec'?' · 추천':'');};
  showModal(g.nameKo,bggStripHtml(g,true)+'<div class="form"><label>플레이 방식'+selection('game-mode',availableKinds.map(x=>[x,({competitive:'경쟁전',solo:'솔로',coop:'협력전'})[x]]),kind)+'</label><label>참가 인원'+selection('game-count',usable.map(n=>[n,countLabel(n)]),count)+'</label>'+(g.localSeatSelection&&count>1?'<label>내 순서'+selection('local-seat',[['random','무작위'],...Array.from({length:count},(_,i)=>[String(i),(i+1)+'P'])],seatChoice)+'</label>':'')+'<div id="opponents">'+picked.map((id,i)=>'<label>상대 '+(i+1)+selection('opponent-'+i,characters.map(c=>[c.id,c.name+' · Lv.'+c.skill]),id)+'</label>').join('')+'</div><button id="randomize">상대 무작위 선택</button>'+gameOptionSpecs(g).map(o=>'<label>'+esc(o.label)+selection('game-option-'+o.id,o.choices.map(c=>[c.value,c.label]),gameOptions[o.id])+'</label>').join('')+'<button id="launch" class="primary" '+(!count||storageError?'disabled':'')+'>경기 시작</button><div class="form-error" id="launch-error"></div></div>'+
   (networkCounts(g).length?'<div class="button-row"><button class="primary" id="network-play">온라인 '+(g.networkVariant==='coop'?'협력전':'대전')+'</button></div>':'')+
   (saved.length?'<h3 style="margin-top:18px">진행 중 경기</h3>'+saved.map(m=>'<div class="record-row"><div><strong>'+esc(m.gameName)+'</strong><p class="muted">'+stamp(m.createdAt)+'</p></div><button data-resume="'+esc(m.id)+'" '+(m.gameVersion!==g.version?'disabled':'')+'>이어하기</button><button class="danger" data-discard="'+esc(m.id)+'">정리</button></div>').join(''):''));
  if($('#network-play'))$('#network-play').onclick=()=>showNetwork(g);
  if($('#local-seat'))$('#local-seat').onchange=e=>{seatChoice=e.target.value;};
  for(const o of gameOptionSpecs(g))$('#game-option-'+o.id).onchange=e=>{gameOptions[o.id]=e.target.value;};
  $('#game-mode').onchange=e=>{kind=e.target.value;form();};$('#game-count').onchange=e=>{count=Number(e.target.value);form();};picked.forEach((_,i)=>$('#opponent-'+i).onchange=e=>{picked[i]=e.target.value;});
  $('#randomize').onclick=()=>{picked=[];form();};
  $('#launch').onclick=async()=>{if(new Set(picked).size!==picked.length){$('#launch-error').textContent='서로 다른 캐릭터를 선택하세요.';return;}try{const players=[humanPlayer(),...picked.map(id=>addPortrait(charOf(id)))];if(g.localSeatSelection){const seat=seatChoice==='random'?Math.floor(Math.random()*players.length):Number(seatChoice);players.splice(seat,0,players.shift());}const m=makeMatch(g,players,{competition:kind==='competitive'});if(g.localSeatSelection)m.localSeatChoice=seatChoice;m.options={variant:kind,...gameOptionValues(g,gameOptions)};await runMatch(m);}catch(e){toast(e.message);}};
  mb.querySelectorAll('[data-resume]').forEach(b=>b.onclick=()=>runMatch(saved.find(m=>m.id===b.dataset.resume)).catch(e=>toast(e.message)));
  mb.querySelectorAll('[data-discard]').forEach(b=>b.onclick=async()=>{if(!confirm('아카이브의 진행 중 경기 항목을 정리할까요? 게임 내부 저장 파일은 삭제하지 않습니다.'))return;try{await update(s=>{s.pending=s.pending.filter(m=>m.id!==b.dataset.discard);});openGame(g);}catch(e){toast(e.message);}});
 }if(!availableKinds.length&&networkCounts(g).length){showNetwork(g);return;}if(!availableKinds.length){showModal(g.nameKo,'<p class="muted">이 게임은 독립 실행만 지원합니다.</p><div class="button-row"><a class="gold" href="'+esc(localEntry(g))+'" target="_blank" rel="noopener">독립 실행</a></div>');return;}form();
}
function matchForSeason(s,f,auto){const game=gameOf(s.gameId);if(!game||game.version!==s.gameVersion)throw Error('시즌의 게임 버전이 현재 등록본과 다릅니다.');const players=f.ids.map(id=>id===HUMAN?humanPlayer():addPortrait(s.roster.find(c=>c.id===id)));
 return makeMatch(game,players,{id:f.id,seed:f.seed,mode:auto?'auto':'play',competition:true,seasonId:s.id});
}
async function persistResult(m,result){await update(s=>{
 const existing=s.records.find(r=>r.id===m.id);
 if(existing){const {id,players,gameName,createdAt,completedAt,seasonId,recordMode,...prev}=existing;if(JSON.stringify(prev)!==JSON.stringify(result))throw Error('이미 다른 경기 결과가 저장되었습니다.');return;}
 if(m.seasonId){const season=s.seasons.find(x=>x.id===m.seasonId);if(!season)throw Error('시즌 없음');acceptLeague(season,m.id,result);}
 const participants=m.players.map(p=>({seat:p.seat,type:p.type,characterId:p.character?.id??null,name:p.character?.name??p.profile?.name??(m.mode==='multiplayer'&&p.seat!==0?'참가자 '+(p.seat+1):'나')}));
 s.records.push({...result,id:m.id,gameName:m.gameName,players:participants,seasonId:m.seasonId,createdAt:m.createdAt,completedAt:result.endedAt||new Date().toISOString(),...(m.mode==='multiplayer'&&!m.competition?{recordMode:'online-coop'}:{})});
 s.pending=s.pending.filter(x=>x.id!==m.id);
 if(m.mode==='multiplayer'&&!m.competition)s.settings.recent[m.gameId]=m.createdAt;
 });}
const gameOverlay=$('#game-overlay'),gameFullscreen=$('#game-fullscreen'),gameRestore=$('#game-restore');
let gameFillFallback=false;
function syncGameFullscreen(){const full=document.fullscreenElement===gameOverlay||gameFillFallback;gameOverlay.classList.toggle('game-full-view',full);gameRestore.hidden=!full;gameFullscreen.setAttribute('aria-pressed',String(full));}
async function leaveGameFullscreen(){gameFillFallback=false;if(document.fullscreenElement===gameOverlay&&document.exitFullscreen){try{await document.exitFullscreen();}catch(e){}}syncGameFullscreen();}
gameFullscreen.onclick=async()=>{if(gameOverlay.hidden)return;if(gameOverlay.classList.contains('game-full-view')){await leaveGameFullscreen();return;}try{if(gameOverlay.requestFullscreen&&document.fullscreenEnabled!==false){await gameOverlay.requestFullscreen();}else gameFillFallback=true;}catch(e){gameFillFallback=true;}syncGameFullscreen();};
gameRestore.onclick=leaveGameFullscreen;
document.addEventListener('fullscreenchange',syncGameFullscreen);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&gameFillFallback){e.preventDefault();leaveGameFullscreen();}});
// Local-only migration: do not fabricate managed START/RESULT or pending records.
async function runStandalone(g){
 if(activeController||autoController){toast('진행 중 경기를 먼저 종료하세요.');return;}
 const ctrl=new AbortController();activeController=ctrl;document.documentElement.dataset.baBusy='1';
 const frame=document.createElement('iframe');frame.title=g.nameKo;frame.allow='autoplay; fullscreen';frame.referrerPolicy='strict-origin-when-cross-origin';
 try{
  cancelModal();gameOverlay.hidden=false;$('#game-title').textContent=g.nameKo;$('#game-status').textContent='로컬 전용 · 전적 미연동';
  $('#game-close').onclick=()=>{if(confirm('게임을 나갈까요? 진행 중인 로컬 경기가 종료됩니다.'))ctrl.abort();};
  const finished=new Promise(resolve=>ctrl.signal.addEventListener('abort',resolve,{once:true}));
  frame.src=gameFrameURL(localEntry(g),g.uiRevision,g.version);$('#game-frame').replaceChildren(frame);
  try{await update(s=>{s.settings.recent[g.id]=new Date().toISOString();});}catch(e){toast(e.message);}
  await finished;
 }finally{
  await leaveGameFullscreen();frame.remove();activeController=null;delete document.documentElement.dataset.baBusy;gameOverlay.hidden=true;render();
 }
}
async function runMatch(m){
 if(!m||activeController||autoController)throw Error('이미 실행 중인 경기가 있습니다.');const game=gameOf(m.gameId);if(!game||game.launchMode==='standalone'||game.version!==m.gameVersion||game.entry!==m.entry)throw Error('현재 등록된 연동 게임 및 버전만 실행 가능합니다.');const ctrl=new AbortController();activeController=ctrl;document.documentElement.dataset.baBusy="1";
 m={...m,players:m.players.map(p=>p.type==='human'?{...p,profile:normalizeProfile(p.profile||state.settings.profile)}:p),uiRevision:game.uiRevision};
 let rematchRequested=false;
 try{await update(s=>{if(s.records.some(r=>r.id===m.id))throw Error('이미 완료된 경기입니다.');if(!s.pending.some(x=>x.id===m.id))s.pending.push(m);if(!m.seasonId)s.settings.recent[m.gameId]=new Date().toISOString();});cancelModal();const overlay=$('#game-overlay');overlay.hidden=false;$('#game-title').textContent=m.gameName;$('#game-close').onclick=()=>{if(confirm('경기를 나갈까요? 저장된 진행은 동일 경기에서 다시 시작할 수 있습니다.'))ctrl.abort();};let savedOnce=false;await connectGame({match:await liveMatch(m),container:$('#game-frame'),onStatus:x=>$('#game-status').textContent=x,signal:ctrl.signal,onResult:r=>persistResult(m,r),onRematch:!m.seasonId&&m.mode==='play'?()=>{rematchRequested=true;}:undefined,onSaved:()=>{savedOnce=true;$('#game-close').onclick=()=>ctrl.abort();toast('경기 결과 저장 완료');}});if(!savedOnce)toast('경기 결과 저장 완료');}catch(e){toast(e.message);}finally{await leaveGameFullscreen();activeController=null;delete document.documentElement.dataset.baBusy;$('#game-overlay').hidden=true;$('#game-frame').replaceChildren();render();}
 if(rematchRequested){
  const roster=m.players.map(p=>p.type==='human'?{id:HUMAN,profile:p.profile}:p.character);
  if(game.localSeatSelection&&m.localSeatChoice==='random'){const human=roster.splice(roster.findIndex(p=>p.id===HUMAN),1)[0];roster.splice(Math.floor(Math.random()*(roster.length+1)),0,human);}
  const next=makeMatch(game,roster,{mode:'play',competition:m.competition});if(game.localSeatSelection)next.localSeatChoice=m.localSeatChoice;
  if(m.options)next.options={...m.options};
  await runMatch(next);
 }
}
function showNetwork(g,code=''){
 if(navigator.onLine===false){toast('온라인 모드에는 인터넷 연결이 필요합니다.');return;}
 if(activeController||autoController){toast('진행 중 경기를 먼저 종료하세요.');return;}
 openLobby({game:g,code,modal,showModal,toast,profile:normalizeProfile(state.settings.profile,{online:true}),characters,makeStart:(session,game,botIds=[],options={})=>{const m=makeMatch(game,[...Array.from({length:session.count},()=>({id:HUMAN})),...botIds.map(id=>addPortrait(charOf(id)))],{mode:'multiplayer',competition:game.networkVariant!=='coop'});return {matchId:m.id,gameId:m.gameId,gameVersion:m.gameVersion,mode:m.mode,seed:m.seed,players:m.players,...(game.networkVariant==='coop'||game.gameOptions?{options:{variant:game.networkVariant||'competitive',...gameOptionValues(game,options)},...(game.networkVariant==='coop'?{createdAt:m.createdAt}:{})}:{})};},onStart:(session,m)=>g.id===probe.id?runProbe(session):void runNetwork(g,session,m)});
}
function runProbe(session){
 let received=0;showModal('네트워크 연결 테스트','<div class="form"><p id="probe-status">연결됨 · 좌석 '+(session.seat+1)+'</p><button class="primary" id="probe-send">테스트 신호 보내기</button><p id="probe-received">수신 0회</p></div>');
 const off=session.on((type,p)=>{if(type==='message'&&p.data?.ping){received++;if($('#probe-received'))$('#probe-received').textContent='수신 '+received+'회 · 좌석 '+(p.from+1);}if(type==='presence'&&$('#probe-status'))$('#probe-status').textContent=p.online?'연결됨':'연결 끊김';});
 $('#probe-send').onclick=()=>{try{session.send(session.seat===0?1:0,{ping:true});toast('전송 완료');}catch(e){toast(e.message);}};
 modal.addEventListener('close',()=>{off();session.close();},{once:true});
}
async function runNetwork(g,session,start){
 if(activeController||autoController){session.close();return;}const ctrl=new AbortController();activeController=ctrl;document.documentElement.dataset.baBusy='1';
 const m={...makeMatch(g,start.players.map(p=>p.type==='human'?{id:HUMAN,profile:p.profile}:{...p.character,lines:charOf(p.character.id)?.lines||{}}),{id:start.matchId,seed:start.seed,mode:'multiplayer',competition:g.networkVariant!=='coop'}),createdAt:g.networkVariant==='coop'&&typeof start.createdAt==='string'&&Number.isFinite(Date.parse(start.createdAt))?new Date(start.createdAt).toISOString():new Date().toISOString()};
 if(g.networkVariant==='coop'||g.gameOptions)m.options={variant:g.networkVariant||'competitive',...gameOptionValues(g,start.options)};
 let fullStart;try{fullStart={...start,...(m.options?{options:m.options}:{}),players:(await liveMatch(m)).players};}catch(e){session.close();activeController=null;delete document.documentElement.dataset.baBusy;toast(e.message);return;}
 const origin=new URL(localEntry(g)).origin,frame=document.createElement('iframe');frame.title=g.nameKo;frame.allow='autoplay; fullscreen';frame.referrerPolicy='strict-origin-when-cross-origin';
 const overlay=$('#game-overlay');overlay.hidden=false;$('#game-title').textContent=g.nameKo;$('#game-status').textContent='온라인 연결 중';$('#game-close').onclick=()=>{if(confirm('온라인 경기에서 나갈까요?'))ctrl.abort();};
 let ready=false,saving=false,saved=false,finish,timer,off;
 const post=(type,payload)=>frame.contentWindow?.postMessage({type,protocolVersion:1,payload},origin);
 const status=()=>{if(ready)post('NET_STATUS',{matchId:m.id,...session.info});if(saved)return;$('#game-status').textContent=session.room.ready?'온라인 경기':'서버 연결 끊김';};
 try{await new Promise((resolve,reject)=>{
  finish=(e)=>e?reject(e):resolve();const queue=[];
  const receive=async e=>{
   if(e.source!==frame.contentWindow||e.origin!==origin||e.data?.protocolVersion!==1)return;const {type,payload:p}=e.data;
   if(type==='READY'&&p?.gameId===g.id&&p.gameVersion===g.version&&p.networkVersion===1){post('START',{...fullStart,network:{version:1,seat:session.seat,hostSeat:0}});if(!ready){ready=true;clearTimeout(timer);status();for(const x of queue)post('NET_RECEIVE',x);queue.length=0;}return;}
   if(!ready||p?.matchId!==m.id)return;
   if(type==='NET_SEND'){try{session.send(p.to,p.data);}catch(err){post('NET_ERROR',{matchId:m.id,message:err.message});}return;}
   if(type==='ERROR'&&g.networkVariant==='coop'){finish(Error(String(p.message||'게임 오류').slice(0,150)));return;}
   if(type==='EXIT'&&saved&&p?.gameId===m.gameId){finish();return;}
   if(type==='RESULT'&&!saving){saving=true;try{if(session.seat===0||g.networkVariant==='coop')await persistResult(m,normalizeNetworkResult(p,m));saved=true;post('ACK',{matchId:m.id});$('#game-status').textContent='저장 완료 · 결과 확인 후 나가기';$('#game-close').onclick=()=>finish();toast('경기 결과 저장 완료');}catch(err){saving=false;post('NET_ERROR',{matchId:m.id,message:err.message});}}
  };
  window.addEventListener('message',receive);ctrl.signal.addEventListener('abort',()=>finish(Error('온라인 경기 종료')),{once:true});
  off=()=>window.removeEventListener('message',receive);
  const stop=session.on((type,p)=>{if(type==='message'){const x={matchId:m.id,...p};if(ready)post('NET_RECEIVE',x);else if(queue.length<128)queue.push(x);}else if(type==='presence'||type==='peer-ready')status();});const prior=off;off=()=>{prior();stop();};
  frame.src=gameFrameURL(localEntry(g),g.uiRevision,g.version);$('#game-frame').append(frame);timer=setTimeout(()=>finish(Error('게임의 온라인 준비 신호가 없습니다.')),15000);
 });}catch(e){toast(e.message);}finally{clearTimeout(timer);off?.();session.close();await leaveGameFullscreen();activeController=null;delete document.documentElement.dataset.baBusy;overlay.hidden=true;frame.remove();render();}
}
function seasonForm(){const eligible=games.filter(g=>g.leaguePlayers.length);if(!eligible.length)return;let game=eligible[0];
 function form(){showModal('슈퍼리그 시작','<div class="form"><label>게임'+selection('season-game',eligible.map(g=>[g.id,g.nameKo]),game.id)+'</label><label>경기 인원'+selection('season-n',game.leaguePlayers.map(n=>[n,n+'인전']),game.leaguePlayers.includes(4)?4:game.leaguePlayers[0])+'</label><label class="checkline"><input id="season-human" type="checkbox" checked> 내가 참가하기</label><p class="form-help">AI 참가자 포함 총 50명 · 기존 완료 시즌 성적 또는 레벨에 따른 5개 포트</p><button class="primary" id="new-season">시즌 생성</button><p id="season-error" class="form-error"></p></div>');$('#season-game').onchange=e=>{game=gameOf(e.target.value);form();};$('#new-season').onclick=async()=>{try{const n=Number($('#season-n').value),human=$('#season-human').checked;const prior=state.seasons.filter(s=>s.gameId===game.id&&s.n===n&&s.stage==='complete').sort((a,b)=>b.completedAt.localeCompare(a.completedAt))[0];let s=createSeason({game,characters,n,human,prior});if(human)s.humanName=myProfile().name;await update(x=>x.seasons.push(s));seasonId=s.id;cancelModal();render();toast('시즌 생성 완료');}catch(e){$('#season-error').textContent=e.message;}};}
 form();
}
function playoffPanel(s){
 const stage=s.stage==='complete'?'final':s.stage;if(stage==='regular')return '';
 const games=s.matches.filter(m=>m.stage===stage),groups=[...new Set(games.map(m=>m.group))];
 if(!games.length)return '';
 const results=groups.map((g,i)=>{const rows=games.filter(m=>m.group===g),ranked=standings(s,rows,rows[0].ids,regularStandings(s).map(x=>x.id));return '<h3 style="margin:12px 0 5px">'+(groups.length>1?'조 '+(i+1):stageName(stage))+'</h3><div class="table-scroll"><table><thead><tr><th>순위</th><th>캐릭터</th><th>경기</th><th>승점</th></tr></thead><tbody>'+ranked.map(r=>'<tr class="'+(r.id===HUMAN?'highlight':'')+'"><td>'+r.rank+'</td><td>'+esc(label(s,r.id))+'</td><td>'+r.played+'</td><td>'+num(r.points)+'</td></tr>').join('')+'</tbody></table></div>';}).join('');
 return '<section class="panel"><h2>'+stageName(stage)+' 순위표</h2>'+results+'</section>';
}
function renderLeague(){
 const eligible=games.filter(g=>g.leaguePlayers.length),ss=state.seasons.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 if(!ss.some(x=>x.id===seasonId))seasonId=ss[0]?.id||null;
 const s=seasonOf(seasonId),pending=s&&pendingRound(s),g=s&&gameOf(s.gameId),blocked=s&&(!g||g.version!==s.gameVersion);
 main.innerHTML=page('슈퍼리그','',eligible.length?btn('새 시즌','id="new-league"',true):'')+'<div class="league-trophy" aria-hidden="true"></div>'+(ss.length?'<div style="margin-bottom:13px">'+selection('season-select',ss.map(s=>[s.id,s.gameName+' · '+s.n+'인 · '+stageName(s.stage)+' · '+s.createdAt.slice(0,10)]),seasonId)+'</div>':'')+
 (!s?empty('진행 중인 리그가 없습니다',eligible.length?'게임과 참가 인원을 선택해 새 시즌을 시작하세요.':'자동 경기와 경쟁전을 지원하는 게임을 등록하면 슈퍼리그를 시작할 수 있습니다.',eligible.length?btn('시즌 만들기','id="first-league"',true):''):
 '<section class="panel"><div class="panel-top"><div><h2>'+esc(s.gameName)+'</h2><p class="subheading">'+s.n+'인전 · '+(s.human?'인간 참가':'AI 전용')+'</p></div><span class="pill">'+esc(stageName(s.stage))+'</span></div><div class="stat-grid"><div class="stat"><b>50</b><small>참가자</small></div><div class="stat"><b>'+s.report.played+'</b><small>정규 경기/인원</small></div><div class="stat"><b>'+s.matches.filter(m=>m.result).length+'</b><small>완료 경기</small></div></div><div class="progress"><i style="width:'+100*s.matches.filter(m=>m.result).length/s.matches.length+'%"></i></div><p class="muted">'+s.matches.filter(m=>m.result).length+' / '+s.matches.length+' 등록 경기 · '+(s.stage==='complete'?'시즌 종료':'진행 중')+'</p>'+
 (s.stage==='complete'?'<h2 class="gold" style="margin-top:10px">챔피언 · '+esc(label(s,s.championId))+'</h2>':blocked?'<p class="form-error">게임 버전이 변경되었거나 등록되지 않았습니다. 이 시즌은 열람만 가능합니다.</p>':autoController?'<p id="auto-progress" class="auto-running">AI 경기를 실행하고 있습니다.</p><button id="stop-auto">자동 진행 중단</button>':'<div class="button-row">'+(pending.some(m=>m.ids.includes(HUMAN))?btn('내 경기 시작','id="human-match"',true):'')+(pending.some(m=>!m.ids.includes(HUMAN))?btn('AI 경기 진행','id="auto-match"',!pending.some(m=>m.ids.includes(HUMAN))):'')+'</div>')+'</section>'+
 (pending.length?'<section class="panel"><div class="panel-top"><h2>'+pending[0].round+'라운드 대진</h2><span class="muted">'+pending.length+'경기 남음</span></div>'+pending.map(m=>'<div class="fixture"><p class="fixture-name '+(m.ids.includes(HUMAN)?'highlight':'')+'">테이블 '+m.table+' · '+(m.ids.includes(HUMAN)?'내 경기':'AI 경기')+'</p><p class="muted">'+m.ids.map(id=>esc(label(s,id))).join(' · ')+'</p></div>').join('')+'</section>':'')+
 playoffPanel(s)+'<section class="panel"><h2>정규리그 순위표</h2><div class="table-scroll"><table><thead><tr><th>순위</th><th>캐릭터</th><th>경기</th><th>승점</th><th>승리</th></tr></thead><tbody>'+regularStandings(s).map(r=>'<tr class="'+(r.id===HUMAN?'highlight':'')+'"><td>'+r.rank+'</td><td>'+esc(label(s,r.id))+'</td><td>'+r.played+'</td><td>'+num(r.points)+'</td><td>'+num(r.wins)+'</td></tr>').join('')+'</tbody></table></div></section>');
 if($('#new-league'))$('#new-league').onclick=seasonForm;if($('#first-league'))$('#first-league').onclick=seasonForm;
 if($('#season-select'))$('#season-select').onchange=e=>{seasonId=e.target.value;render();};
 if($('#human-match'))$('#human-match').onclick=()=>{try{const f=pending.find(m=>m.ids.includes(HUMAN));const m=state.pending.find(x=>x.id===f.id)||matchForSeason(s,f,false);runMatch(m).catch(e=>toast(e.message));}catch(e){toast(e.message);}};
 if($('#auto-match'))$('#auto-match').onclick=()=>runAuto(s.id);
 if($('#stop-auto'))$('#stop-auto').onclick=()=>autoController?.abort();
}
async function runAuto(id){
 if(autoController||activeController)return;const ctrl=new AbortController();autoController=ctrl;document.documentElement.dataset.baBusy="1";render();let done=0;
 try{while(!ctrl.signal.aborted){const s=seasonOf(id);const f=pendingRound(s).find(m=>!m.ids.includes(HUMAN));if(!f)break;const m=matchForSeason(s,f,true);
   // Automatic jobs do not require in-progress game saves, but preserve IDs and seeds in season schedule.
   await connectGame({match:await liveMatch(m),container:document.body,auto:true,signal:ctrl.signal,onResult:r=>persistResult(m,r),onStatus:x=>{const e=$('#auto-progress');if(e)e.textContent='자동 경기 '+(done+1)+' · '+x;}});
   done++;if(done%4===0)await new Promise(r=>setTimeout(r,20));
  }if(!ctrl.signal.aborted)toast(done+'경기 자동 진행 완료');
 }catch(e){toast(e.message);}finally{autoController=null;delete document.documentElement.dataset.baBusy;render();}
}
function renderRecords(){
 const all=state.records,hasHuman=r=>r.players?.some(p=>p.type==='human'),mine=all.filter(hasHuman),league=all.filter(r=>r.seasonId),wins=mine.reduce((v,r)=>{const p=r.players.find(p=>p.type==='human'),a=r.ranking?.find(x=>x.seat===p.seat);return v+(a?.rank===1?1:r.result?.outcome==='win'?1:0);},0);
 const list=all.filter(r=>recordFilter==='all'||(recordFilter==='league'?r.seasonId:hasHuman(r))).slice().sort((a,b)=>b.completedAt.localeCompare(a.completedAt));
 main.innerHTML=page('개인 전적 & 기록',all.length+'경기')+'<div class="stat-grid"><div class="stat"><b>'+mine.length+'</b><small>내 경기</small></div><div class="stat"><b>'+(mine.length?Math.round(100*wins/mine.length)+'%':'—')+'</b><small>승률</small></div><div class="stat"><b>'+league.length+'</b><small>리그 경기</small></div></div><div class="toolbar"><div class="filters">'+[['personal','개인 전적'],['league','리그'],['all','전체']].map(([v,t])=>'<button data-rfilter="'+v+'" class="filter '+(recordFilter===v?'selected':'')+'">'+t+'</button>').join('')+'</div></div>'+
 (list.length?'<section class="panel">'+list.map(r=>{const p=r.players?.find(p=>p.type==='human'),rank=r.ranking?.find(x=>x.seat===p?.seat),out=rank?rank.rank+'위':r.result?({win:'승리',lose:'패배',draw:'무승부',completed:'완료'})[r.result.outcome]:r.ranking?.filter(x=>x.rank===1).map(x=>r.players.find(p=>p.seat===x.seat)?.name).join(' · ')||'완료';return '<div class="record-row"><div><strong>'+esc(r.gameName)+'</strong><p class="muted">'+esc(stamp(r.completedAt))+' · '+(r.seasonId?'슈퍼리그':r.recordMode==='online-coop'?'온라인 협력전':'일반 경기')+(r.result?.score!=null&&gameOf(r.gameId)?.resultScoreLabel?' · '+esc(gameOf(r.gameId).resultScoreLabel)+' '+esc(r.result.score):'')+'</p></div><span class="pill">'+esc(out)+'</span></div>';}).join('')+'</section>':empty('기록이 없습니다','게임을 완료하면 경기 기록이 자동으로 저장됩니다.'))+
 (state.pending.length?'<section class="panel"><h2>진행 중 경기</h2>'+state.pending.map(m=>'<div class="record-row"><div><strong>'+esc(m.gameName)+'</strong><p class="muted">'+stamp(m.createdAt)+'</p></div><button data-pending="'+esc(m.id)+'" '+(gameOf(m.gameId)?.version!==m.gameVersion?'disabled':'')+'>이어하기</button></div>').join('')+'</section>':'');
 main.querySelectorAll('[data-rfilter]').forEach(b=>b.onclick=()=>{recordFilter=b.dataset.rfilter;render();});main.querySelectorAll('[data-pending]').forEach(b=>b.onclick=()=>runMatch(state.pending.find(x=>x.id===b.dataset.pending)).catch(e=>toast(e.message)));
}
function download(name,text){const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
async function profileImage(file){
 if(!file||!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>25*1024*1024)throw Error('25MB 이하 JPG, PNG, WebP 사진을 선택하세요.');
 const url=URL.createObjectURL(file);
 try{const im=new Image();im.src=url;await im.decode();if(!im.naturalWidth||!im.naturalHeight)throw Error('사진을 열 수 없습니다.');
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 const w=Math.min(im.naturalWidth,im.naturalHeight*3/4),h=w*4/3,x=(im.naturalWidth-w)/2;
 const encode=(width,limit)=>{for(let size=width;size>=72;size=Math.floor(size*.8)){canvas.width=size;canvas.height=Math.round(size*4/3);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(im,x,0,w,h,0,0,canvas.width,canvas.height);for(const quality of [.84,.7,.55,.4]){const data=canvas.toDataURL('image/webp',quality);if(data.length<=limit&&/^data:image\/(webp|png|jpeg);base64,/.test(data))return data;}}throw Error('사진 용량을 줄일 수 없습니다.');};
 return {portrait:encode(384,180000),onlinePortrait:encode(160,12000)};
 }finally{URL.revokeObjectURL(url);}
}
function openSettings(){showModal('아카이브 설정','<section class="setting"><h3>내 프로필</h3><div class="human-profile-editor"><div id="human-profile-preview" class="human-profile-preview"></div><div class="form"><label>닉네임<input id="human-profile-name" maxlength="32" placeholder="나" value="'+esc(myProfile().name)+'"></label><div class="button-row"><button id="human-profile-pick">사진 선택</button><button id="human-profile-remove">사진 지우기</button></div><input id="human-profile-file" type="file" accept="image/jpeg,image/png,image/webp" hidden><button id="human-profile-save" class="primary">프로필 저장</button><p id="human-profile-error" class="form-error"></p></div></div><p class="subheading">게임과 리그에 표시됩니다. 온라인 경기에서는 작은 초상화와 닉네임을 같은 방 참가자에게 전달합니다.</p></section><section id="pwa-settings" class="setting"></section>'+
 '<section class="setting"><h3>기록 백업</h3><p>전적·리그·라이브러리 설정 및 내 프로필을 JSON으로 저장합니다. AI 캐릭터 이미지는 포함되지 않습니다.</p><p class="subheading">마지막 백업: '+(state.settings.lastBackup?esc(stamp(state.settings.lastBackup)):'없음')+'</p><button id="export" class="primary">백업 내보내기</button><button id="import">백업 가져오기</button><input id="backup-file" type="file" accept=".json,application/json" hidden></section>'+
 '<section class="setting"><h3>네트워크</h3><button id="network-probe">연결 테스트</button></section>'+
 '<section class="setting"><h3>버전</h3><p>BA Season 2 · v0.4.1 · PWA</p></section>');
 let draft={...myProfile(),onlinePortrait:normalizeProfile(state.settings.profile,{online:true}).portrait},loading=false;
 const showPreview=()=>{const n=normalizeProfile({name:$('#human-profile-name').value}).name,el=$('#human-profile-preview');el.replaceChildren();if(draft.portrait){const im=document.createElement('img');im.src=draft.portrait;im.alt=n;el.append(im);}else el.textContent=n.slice(0,1);};
 const err=e=>{const el=$('#human-profile-error');if(el)el.textContent=e?.message||String(e);};
 $('#human-profile-name').oninput=showPreview;
 $('#human-profile-pick').onclick=()=>$('#human-profile-file').click();
 $('#human-profile-file').onchange=async e=>{const f=e.target.files?.[0];if(!f||loading)return;const field=e.target;loading=true;$('#human-profile-save').disabled=true;try{const art=await profileImage(f);if(!field.isConnected)return;Object.assign(draft,art);showPreview();err('');}catch(e){if(field.isConnected)err(e);}finally{loading=false;if(field.isConnected){$('#human-profile-save').disabled=false;field.value='';}}};
 $('#human-profile-remove').onclick=()=>{if(loading)return;draft.portrait=draft.onlinePortrait=null;showPreview();};
 $('#human-profile-save').onclick=async()=>{if(loading)return;try{draft.name=normalizeProfile({name:$('#human-profile-name').value}).name;await update(s=>{s.settings.profile={...draft,updatedAt:new Date().toISOString()};});render();showPreview();toast('내 프로필 저장 완료');}catch(e){err(e);}};
 showPreview();
 mountPwaSettings($('#pwa-settings'));
 $('#network-probe').onclick=()=>showNetwork(probe);
 $('#export').onclick=async()=>{try{await update(s=>{s.settings.lastBackup=new Date().toISOString();});download('BAS2-backup-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(exportBackup(state)));openSettings();toast('백업 파일 생성 완료');}catch(e){toast(e.message);}};
 $('#import').onclick=()=>$('#backup-file').click();$('#backup-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>100*1024*1024)throw Error('S2 데이터 백업이 너무 큽니다.');const b=JSON.parse(await f.text());await update(s=>Object.assign(s,mergeBackup(s,b)));render();openSettings();toast('백업 병합 완료');}catch(e){toast(e.message);}};

}
$('#settings').onclick=openSettings;window.addEventListener('hashchange',nav);initPwa();init();

