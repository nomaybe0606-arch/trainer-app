// All checks run against the selected candidate, not the unrelated dirty tree.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
const root=process.cwd(),candidate=JSON.parse(readFileSync('output/m44-release-20261119/candidate.json','utf8'));
assert.equal(candidate.profile,'production');assert.equal(candidate.supabaseRef,'hcmkxgdavtxeeekvucis');
const jobs=[
 ['typecheck-app',[resolve('node_modules/typescript/bin/tsc'),'--noEmit','-p','tsconfig.app.json']],
 ['typecheck-node',[resolve('node_modules/typescript/bin/tsc'),'--noEmit','-p','tsconfig.node.json']],
 ['lint',[resolve('node_modules/eslint/bin/eslint.js'),'.']],
 ['migrations',['scripts/generate-migration-bundle.mjs','--check']],
 ['migration-catalog',['scripts/check-db-migrations.mjs']],
 ['rls-conventions',['scripts/check-db-rls.mjs']],
 ['m44-generator',['scripts/generate-exercise-measurement-migration.mjs','--check']],
 ...['check-client-quick-workout','check-workout-viewport','check-workout-inputs','check-workout-input-layout','check-workout-scroll-layout','check-exercise-measurements','check-exercise-measurements-react','check-calendar-preview-model','check-calendar-preview-react','check-calendar-preview-layout','check-m42-session','check-m42-autosave-react','check-m42-copy-react','check-m42-conflict-react','check-builder-draft-version-react','check-pwa-build-info-react','check-pwa-resume-react','check-pwa-production-readiness','check-native-ota','check-native-ota-react'].map(name=>[name,['scripts/'+name+'.mjs']]),
 ['history',['--experimental-strip-types','scripts/check-exercise-history.mjs']],
 ['parallel',['--experimental-strip-types','scripts/check-parallel-workout-groups.mjs']],
 ['trial-ui',['--experimental-strip-types','scripts/check-pro-trial-ui-model.mjs']],
 ['pro-personalization',['--experimental-strip-types','scripts/check-pro-personalization.mjs']],
 ['referrals',['--experimental-strip-types','scripts/check-referral-entitlements.mjs']],
 ['local-postgres-M44',['scripts/run-client-quick-workout-db.mjs','--measurements']],
];
const results=[];let cursor=0;
const execute=([name,args])=>new Promise(done=>{
 const started=Date.now(),child=spawn(process.execPath,args,{cwd:candidate.source,windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env}});let output='';
 child.stdout.on('data',b=>{output+=b;});child.stderr.on('data',b=>{output+=b;});
 child.on('error',error=>{output+='\n'+error.message;});child.on('close',code=>{
  writeFileSync(resolve(candidate.run,name+'.log'),output);const result={name,status:code===0?'PASS':'FAIL',exitCode:code,milliseconds:Date.now()-started};results.push(result);
  writeFileSync(resolve(candidate.run,'verification-progress.json'),JSON.stringify({results},null,2));console.log(result.status+' '+name);done();
 });
});
await Promise.all([0,1,2].map(async()=>{while(cursor<jobs.length){const job=jobs[cursor++];await execute(job);}}));
const result={status:results.every(r=>r.status==='PASS')?'PASS':'FAIL',candidateSource:candidate.source,buildId:candidate.buildId,checks:results,hostedConnections:false,androidApkBuilt:false,productionWrites:0};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
let secrets=0;
for(const[path,sha]of Object.entries(candidate.sourceFiles)){
 const bytes=readFileSync(resolve(candidate.source,path));assert.equal(digest(bytes),sha,'Selected source changed during checks: '+path);
 const text=bytes.toString('utf8');secrets+=(text.match(/(?:sbp_|sb_secret_)[A-Za-z0-9_-]{20,}/g)??[]).length;
 assert(!path.startsWith('output/')&&!path.startsWith('.env')&&!/\.(apk|dpapi|jks|keystore)$/.test(path));
}
assert.equal(secrets,0,'Secret-like credential in selected release files');
result.releaseBoundary={selectedFiles:Object.keys(candidate.sourceFiles).length,secretPatternMatches:secrets,sourceHashesMatch:true,monitoringExcluded:candidate.excludedMonitoring,publicKeyRole:candidate.clientKeyRole};
result.javascriptAssets=candidate.assets.filter(a=>a.path.endsWith('.js')).map(a=>({...a,gzipBytes:gzipSync(readFileSync(resolve(candidate.source,'dist',a.path))).length}));
writeFileSync(resolve(candidate.run,'verification.json'),JSON.stringify(result,null,2));writeFileSync(resolve(root,'output/m44-release-20261119/verification.json'),JSON.stringify(result,null,2));
if(result.status!=='PASS')process.exitCode=1;
