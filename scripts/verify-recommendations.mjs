import fs from 'node:fs';
import {spawn} from 'node:child_process';
const directory='output/recommendations';
fs.mkdirSync(directory,{recursive:true});
const steps=[
 ['types',['node_modules/typescript/bin/tsc','-b','--pretty','false']],
 ['build',['node_modules/vite/bin/vite.js','build']],
 ['server-tests',['--test','--test-reporter=spec','server/tests/*.test.js']],
 ['ui-tests',['--test','--test-reporter=spec','tests/*.test.mjs']],
 ['source-lint',['node_modules/oxlint/bin/oxlint','src','server','tests','scripts/qa-recommendations-sql.mjs','scripts/qa-recommendations-browser.mjs','--format=stylish']]
];
const wanted=new Set(process.argv.slice(2));
const results=await Promise.all(steps.filter(([name])=>!wanted.size || wanted.has(name)).map(([name,args])=>new Promise(resolve=>{
 const log=fs.createWriteStream(directory+'/'+name+'.log');
 const child=spawn(process.execPath,args,{stdio:['ignore','pipe','pipe'],windowsHide:true});
 child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
 child.once('error',error=>{log.end(error.message);resolve({name,exitCode:1,error:error.message});});
 child.once('exit',code=>{log.end();console.log(name+': '+(code===0?'PASS':'FAIL'));resolve({name,exitCode:code});});
})));
let previous=[];
try {previous=JSON.parse(fs.readFileSync(directory+'/verification-results.json','utf8')).results || [];}catch{}
const combined=steps.map(([name])=>results.find(result=>result.name===name)||previous.find(result=>result.name===name)||{name,exitCode:null});
fs.writeFileSync(directory+'/verification-results.json',JSON.stringify({status:combined.every(r=>r.exitCode===0)?'PASS':'FAIL',results:combined},null,2));
if(results.some(r=>r.exitCode!==0))process.exitCode=1;
