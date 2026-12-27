import {build,verifyStatic,requiredChecks} from '../tools/package.mjs';
import {fileURLToPath} from 'node:url';
const out=process.argv[2];if(!out)throw Error('fixture output directory required');
await build(fileURLToPath(new URL('./fixture',import.meta.url)),out,{fixture:true});
const identity=await verifyStatic(out,{fixture:true});
console.log(JSON.stringify({identity,required:requiredChecks(identity)}));
