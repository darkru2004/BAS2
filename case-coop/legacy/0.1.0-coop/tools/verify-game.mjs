import {verifyStatic,verifyReport,requiredChecks} from './package.mjs';
const [dir,report]=process.argv.slice(2);if(!dir)throw Error('사용법: node case/tools/verify-game.mjs <game-dir> [trusted-browser-report.json]');
const identity=report?await verifyReport(dir,report):await verifyStatic(dir);
console.log(JSON.stringify({identity,required:requiredChecks(identity),static:'pass',browser:report?'pass':'not-run'},null,2));
