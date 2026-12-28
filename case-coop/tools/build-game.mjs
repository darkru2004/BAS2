import {build} from './package.mjs';
const [source,out]=process.argv.slice(2);
if(!source||!out)throw Error('사용법: node case/tools/build-game.mjs <source> <output>');
console.log(JSON.stringify(await build(source,out),null,2));
