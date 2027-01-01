import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const base=new URL('../',import.meta.url);
const src=readFileSync(new URL('src/dialogue-runtime.js',base),'utf8');
const roster=JSON.parse(readFileSync(new URL('data/characters.json',base))).characters;
const games=JSON.parse(readFileSync(new URL('data/games.json',base))).games;
function setup(game,players=[],mode='competitive'){
 const d=JSON.parse(execFileSync('python3',['tools/dialogue_build.py',game,'--json'],{encoding:'utf8',maxBuffer:8e6}));
 const w={__BA_DIALOGUE_DATA__:d,addEventListener(){}};
 vm.runInNewContext(src,{window:w});w.BADialogue.start({matchId:'test',mode,players});
 return [w.BADialogue,d];
}
test('all 50 identities, all registered games, new assist/draw, standalone and auto suppression',()=>{
 for(const game of games){
   const [api,d]=setup(game.id);
   for(const c of roster){const actor={id:c.id};assert(d.characters[c.id].lines.start.length);for(const event of ['start','good','bad','win','lose','assist','draw'])assert(api.say(1,event,{actor}),game.id+'/'+c.id+'/'+event);}
   assert.equal(api.say(0,'start',{actor:{id:'unknown'}}),'');
   assert.equal(api.say(0,'start',{actor:{id:'rapi',type:'human'}}),'');
 }
 const [api]=setup('scout',[{seat:0,type:'ai',character:{id:'rapi'}}],'auto');
 assert.equal(api.say(0,'start'),'');
});
test('restored exact S1 Nordic/duel/lama/lobo/patchwork/azul/defuse packs',()=>{
 for(const [game,event,key] of [['ticket-to-ride-nordic','claim','claim'],['7-wonders-duel','build','build'],['lama','lama.quit','lama.quit'],['lobo-77','hurt','hurt'],['patchwork','good','good'],['azul','good','good'],['exploding-kittens','defuse','good']]){
  const [api,d]=setup(game);const p=d.events[key]?.lines?.rapi||d.characters.rapi.gameLines[key];
  assert(p?.length,game);assert(p.includes(api.say(1,event,{actor:{id:'rapi'}})),game);
 }
});
test('directed relationships use actual participating target, no unknown or human speaker, no repeat, stable event',()=>{
 const p=[{seat:0,type:'ai',character:{id:'yuno'}},{seat:1,type:'ai',character:{id:'yukiteru'}},{seat:2,type:'human',profile:{name:'player'}}];
 const [api,d]=setup('scout',p);
 const lines=d.characters.yuno.withLines.yukiteru.start;
 const a=api.say(0,'start',{eventId:1}),b=api.say(0,'start',{eventId:2});
 assert(lines.includes(a));assert(lines.includes(b));assert.notEqual(a,b);assert.equal(api.say(0,'start',{eventId:1}),a);
 assert.equal(api.say(2,'start',{actor:{id:'rapi'}}),'');
 assert(d.characters.yuno.withLines.yukiteru.assist.includes(api.say(0,'assist',{targetSeat:1})));
 assert(!d.characters.yuno.withLines.yukiteru.assist.includes(api.say(0,'assist',{targetSeat:2})));
});
