/* Board Archive dialogue runtime — platform-owned; never uses engine RNG. */
(function(g){
"use strict";
const D=g.__BA_DIALOGUE_DATA__;if(!D)return;
const chars=D.characters, byName=new Map(Object.entries(chars).map(([id,c])=>[c.name,id]));
let roster=[],match=null,mode=null,seq=0,previous=new Map(),cache=new Map();
function reset(){seq=0;previous.clear();cache.clear();}
function start(p){if(!p||!Array.isArray(p.players)||p.matchId===match)return;match=p.matchId;mode=p.mode;roster=p.players;reset();}
g.addEventListener?.("message",e=>{if(e.source===g.parent&&e.origin===g.location.origin&&e.data?.type==="START"&&e.data.protocolVersion===1)start(e.data.payload);});
function idOf(a){if(typeof a==="string")return chars[a]?a:byName.get(a);if(!a||a.type==="human"||a.human===true||a.isHuman===true||a.isBot===false||a.remote===true)return null;return [a.character?.id,a.char?.id,a.characterId,a.id].find(id=>chars[id])||byName.get(a.character?.name||a.char?.name||a.name);}
function at(seat){return roster.find(p=>p.seat===seat);}
function pool(v){return Array.isArray(v)?v.filter(s=>typeof s==="string"&&s.trim()):[];}
function resolve(seat,event,opt={}){
 if(mode==="auto"||typeof event!=="string")return "";
 const actor=at(seat)||opt.actor;if(!actor||actor.type==="human"||actor.human===true||actor.isHuman===true||actor.isBot===false||actor.remote===true)return "";
 const id=idOf(actor);if(!id)return "";
 let target=idOf(at(opt.targetSeat)||opt.target);const ch=chars[id],pack=D.events[event];
 if(target===id)target=null;
 if(event==="start"&&!target){target=roster.map(idOf).find(t=>t&&t!==id&&pool(ch.withLines?.[t]?.start).length)||null;}
 const exact=[event,D.gameId+"."+event];
 const fb=Array.isArray(pack?.fallback)?pack.fallback:[];
 const alias={attack:["block"],defuse:["good"],hurt:["bad"],pressure:["block"],build:["good"],build_special:["good"],discard:["bad"],claim:["good"],"tunnel.cancel":["bad"],station:["good"],rev:["attack","block"],x2:["attack","block"],trade:["assist"],hit:["good"],slay:["good"],danger:["bad"],refuse:["block"],no_move:["bad"],"lama.quit":["bad"],"lama.draw":["bad"],"lama.clear":["good"],"lama.refund":["good"],"lama.comeback":["overtaken"]};
 let candidates=[];
 const put=v=>{if(!candidates.length)candidates=pool(v);};
 if(target){put(pack?.pairs?.[id]?.[target]);for(const k of [...exact.map(k=>k+"."+target),...exact])put(ch.withLines?.[target]?.[k]);}
 put(pack?.lines?.[id]);
 for(const k of exact)put(ch.gameLines?.[k]);
 put(ch.lines?.[event]);
 for(const k of [...fb,...(alias[event]||[])]){
   if(target){put(ch.withLines?.[target]?.[k]);put(ch.withLines?.[target]?.[D.gameId+"."+k+"."+target]);}
   put(D.events[k]?.lines?.[id]);
   // Attack must not fall through to the defuse-only Exploding Kittens good override.
   if(k!=="good"||event!=="attack")put(ch.gameLines?.[k]);
   put(ch.lines?.[k]);
 }
 if(!candidates.length)return "";
 const key=opt.eventId==null?null:id+":"+event+":"+String(opt.eventId);
 if(key&&cache.has(key))return cache.get(key);
 const old=previous.get(id),fresh=candidates.filter(v=>v!==old),choices=fresh.length?fresh:candidates;
 let h=2166136261;for(const s of id+":"+event+":"+String(opt.eventId??++seq))h=Math.imul(h^s.charCodeAt(0),16777619);
 const line=choices[(h>>>0)%choices.length];previous.set(id,line);
 if(key){cache.set(key,line);if(cache.size>256)cache.delete(cache.keys().next().value);}
 return line;
}
g.BADialogue=Object.freeze({say:resolve,reset,start,version:1,gameId:D.gameId});
})(window);
