// Local source selection only: no commit, push, hosted SQL, APK or deployment.
import assert from 'node:assert/strict';
import { readFileSync,writeFileSync,mkdirSync,existsSync,copyFileSync,readdirSync,symlinkSync } from 'node:fs';
import { resolve,dirname,relative } from 'node:path';
import { execFileSync,spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root=process.cwd(),baseHead='05704fd731681a4e70215bce52aef6add13ec1e4';
assert.equal(execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),baseHead,'Review changed HEAD before preparing another release');
const out=resolve('output/m44-release-20261119'),run=resolve(out,'candidate-'+Date.now());mkdirSync(run,{recursive:true});
const source=resolve(run,'source'),baseline=resolve(run,'baseline');mkdirSync(source);mkdirSync(baseline);
const archive=resolve(run,'head.tar');execFileSync('git',['archive','--format=tar','--output='+archive,baseHead]);
for(const dir of [source,baseline])execFileSync('tar',['-xf',archive,'-C',dir]);
const files=[
 ...['BottomNav','ClientProfile','Dashboard','ExerciseHistorySheet','ExerciseVariationPicker','HoldPreviewShell','ProgressionView','TemplateHoldPreview','WorkoutBuilder','WorkoutHoldPreview','ZeroClearingNumberInput','MeasurementHeading','WorkoutInputFlow','CalendarDayPreview'].map(n=>'src/components/'+n+'.tsx'),
 ...['exerciseHistoryMatching','exerciseHistoryModel','exerciseHistoryService','hooks','mobileBehavior','previousWorkoutCopy','templateService','types','useTemplateHoldPreview','useVisualViewportStyle','useWorkoutHoldPreview','workoutConflicts','workoutDetail','workoutDraftPresentation','workoutSaveConfirmation','workoutService','exerciseMeasurements','workoutNumberInput','calendarDayPreview','holdPreviewPosition','useCalendarDayPreview'].map(n=>'src/lib/'+n+'.ts'),
 'src/lib/preferences.tsx','src/design-system.css',
 ...['check-builder-draft-version-react','check-m42-autosave-react','check-m42-conflict-react','check-m42-copy-react','check-m42-db','check-client-quick-workout','check-exercise-measurements-react','check-exercise-measurements','check-workout-input-layout','check-workout-inputs','check-workout-scroll-layout','check-workout-viewport','generate-exercise-measurement-migration','run-client-quick-workout-db','check-calendar-preview-layout','check-calendar-preview-model','check-calendar-preview-react','inspect-m44-release','prepare-five-stage-release','verify-five-stage-release'].map(n=>'scripts/'+n+'.mjs'),
 'scripts/lib/m42Additional.mjs','scripts/lib/exerciseMeasurementDbChecks.mjs','scripts/lib/releaseM44Tools.mjs','scripts/lib/releaseM44Gateway.ps1','scripts/lib/releaseM44Http.ps1',
 'scripts/check-pro-personalization.mjs','scripts/check-pwa-production-readiness.mjs',
 'supabase/migrations/20261119120000_exercise_measurements.sql','supabase/proposals/exercise-measurements-20261119/M44.sql','supabase/manual_apply_all_migrations.sql',
 ...['CLIENT-QUICK-WORKOUT','IOS-WORKOUT-SCROLL','ENTER-NUMERIC-INPUTS','EXERCISE-MEASUREMENTS','CALENDAR-DAY-PREVIEW','FIVE-STAGE-RELEASE'].map(n=>'docs/audit/'+n+'-20261119.md'),
 'release/coachflow-five-stage-20261119.json',
];
const unique=[...new Set(files)].sort(),hash=b=>createHash('sha256').update(b).digest('hex');
const releaseManifestPath='release/coachflow-five-stage-20261119.json';
const releaseManifest=JSON.parse(readFileSync(releaseManifestPath,'utf8'));releaseManifest.releaseFiles=unique;
writeFileSync(releaseManifestPath,JSON.stringify(releaseManifest,null,2)+'\n');
const sanitized=[];
for(const path of unique){
 let text=readFileSync(path,'utf8').replace(/\r\n/g,'\n');
 if(['src/lib/workoutService.ts','src/lib/exerciseHistoryService.ts'].includes(path)){
  assert(text.includes("import { recordSafeError } from './diagnostics';"));
  text=text.replace("import { recordSafeError } from './diagnostics';\n",'');
  text=text.replaceAll(".catch(error=>{recordSafeError('WorkoutEditor',error);throw error;})",'');
  text=text.replace("if (error) { recordSafeError('History',error); throw error; }",'if (error) throw error;');
  assert(!text.includes('recordSafeError'));sanitized.push(path);
 }
 mkdirSync(dirname(resolve(source,path)),{recursive:true});writeFileSync(resolve(source,path),text);
}
assert.equal(sanitized.length,2);
// All independent monitoring/startup/Auth/payment/native changes remain at HEAD.
for(const path of ['package.json','package-lock.json','src/main.tsx','src/components/AppUpdateNotice.tsx','src/lib/supabase.ts','src/lib/entitlementAccess.ts','src/lib/referrals.ts','src/lib/feedbackService.ts','src/vite-env.d.ts','capacitor.config.ts','vercel.json','android/app/build.gradle'])assert.equal(hash(readFileSync(resolve(source,path))),hash(readFileSync(resolve(baseline,path))),path);
assert(!existsSync(resolve(source,'src/lib/diagnostics.ts'))&&!existsSync(resolve(source,'src/lib/errorMonitoring.ts')));
const candidateFiles=Object.fromEntries(unique.map(p=>[p,hash(readFileSync(resolve(source,p)))]));
const empty=resolve(run,'empty');writeFileSync(empty,'');let patch='';
for(const path of unique){
 const added=!existsSync(resolve(baseline,path));
 const diff=spawnSync('git',['-c','core.safecrlf=false','diff','--no-index','--no-ext-diff','--',added?'empty':'baseline/'+path,'source/'+path],{cwd:run,encoding:'utf8',windowsHide:true,maxBuffer:6e6});
 assert([0,1].includes(diff.status),'Diff failed: '+path);if(!diff.stdout)continue;
 let part=diff.stdout.replace(/^diff --git .*$/m,`diff --git a/${path} b/${path}`).replace(/^--- .*$/m,added?'--- /dev/null':`--- a/${path}`).replace(/^\+\+\+ .*$/m,`+++ b/${path}`);
 if(added)part=part.replace(/^index [a-f0-9]+\.\.([a-f0-9]+) 100644$/m,'new file mode 100644\nindex 0000000..$1');
 patch+=part;
}
const patchFile=resolve(run,'reviewed-release.patch');writeFileSync(patchFile,patch);
execFileSync('git',['apply','--check','--directory='+relative(root,baseline).replaceAll('\\','/'),patchFile],{encoding:'utf8',windowsHide:true});
mkdirSync(resolve(source,'output'),{recursive:true});symlinkSync(resolve(root,'output/pro-trial-runtime'),resolve(source,'output/pro-trial-runtime'),'junction');
const env={...process.env};for(const key of Object.keys(env))if(key.startsWith('VITE_'))delete env[key];
const local=Object.fromEntries(readFileSync('.env','utf8').split(/\r?\n/).filter(l=>/^[A-Z_]+=/.test(l)).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1).replace(/^["']|["']$/g,'')]));
assert.equal(new URL(local.VITE_SUPABASE_URL).hostname,'hcmkxgdavtxeeekvucis.supabase.co');
const payload=local.VITE_SUPABASE_ANON_KEY.startsWith('sb_publishable_')?{ref:'hcmkxgdavtxeeekvucis',role:'publishable'}:JSON.parse(Buffer.from(local.VITE_SUPABASE_ANON_KEY.split('.')[1],'base64url'));assert.equal(payload.ref,'hcmkxgdavtxeeekvucis');assert(['anon','publishable'].includes(payload.role));
const keyCheck=JSON.parse(execFileSync('C:/Users/Владик/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe',['-NoProfile','-NonInteractive','-File','scripts/lib/releaseM44Http.ps1'],{input:JSON.stringify({url:'https://hcmkxgdavtxeeekvucis.supabase.co/auth/v1/settings',headers:{apikey:local.VITE_SUPABASE_ANON_KEY}}),encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:35000}));assert.equal(keyCheck.status,200,'Pinned production public key was not accepted by its Auth endpoint');
Object.assign(env,{VITE_SUPABASE_URL:'https://hcmkxgdavtxeeekvucis.supabase.co',VITE_SUPABASE_ANON_KEY:local.VITE_SUPABASE_ANON_KEY,VITE_DATA_PROVIDER:'supabase',VITE_COACHFLOW_PROFILE:'production',VITE_ENABLE_M35_BRIDGE:'false'});
const build=spawnSync(process.execPath,[resolve(root,'node_modules/vite/bin/vite.js'),'build'],{cwd:source,env,encoding:'utf8',windowsHide:true,maxBuffer:5e6});writeFileSync(resolve(run,'build.log'),build.stdout+build.stderr);assert.equal(build.status,0,'Isolated release build failed');
const dist=resolve(source,'dist'),assets=[];let text='';const walk=dir=>{for(const entry of readdirSync(dir,{withFileTypes:true})){const path=resolve(dir,entry.name);if(entry.isDirectory())walk(path);else{const data=readFileSync(path);assets.push({path:relative(dist,path).replaceAll('\\','/'),bytes:data.length,sha256:hash(data)});if(/\.(js|css|html|json|webmanifest)$/.test(path))text+=data.toString('utf8');}}};walk(dist);
assert(text.includes('https://hcmkxgdavtxeeekvucis.supabase.co'));assert(!text.includes('njoazsdgeehxvaieyodw')&&!text.includes('sbp_')&&!text.includes('sb_secret_')&&!text.includes('PRIVATE KEY'));
for(const token of text.match(/[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/g)??[])try{const p=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));if(p.role)assert.equal(p.role,'anon','Privileged JWT in release');}catch(error){if(error.code==='ERR_ASSERTION')throw error;}
assert(!text.includes('sentry.io')&&!text.includes('BrowserClient'),'Independent monitoring included in release');
const report={status:'LOCAL_CANDIDATE_BUILT_NOT_DEPLOYED',at:new Date().toISOString(),baseHead,source,run,patch:patchFile,patchSha256:hash(patch),patchAppliesToHead:true,sourceFiles:candidateFiles,sanitized,profile:'production',supabaseRef:payload.ref,clientKeyRole:payload.role,measurementMigration:'20261119120000',m44Sha256:hash(readFileSync(resolve(source,'supabase/migrations/20261119120000_exercise_measurements.sql'))),buildId:JSON.parse(readFileSync(resolve(dist,'app-version.json'))).buildId,assets,excludedMonitoring:true,androidChanged:false,productionWrites:0,hostedTestApplied:false,gitIndexChanged:false};
writeFileSync(resolve(run,'candidate.json'),JSON.stringify(report,null,2));writeFileSync(resolve(out,'candidate.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,source,files:unique.length,sanitized,buildId:report.buildId,assets:assets.length,patchAppliesToHead:true,productionWrites:0},null,2));
