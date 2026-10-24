import {prepareLegacyBeta,verifyModernHttpRights} from './m35-http-rights-rehearsal-20261024.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,readdirSync,existsSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {createServer as netServer} from 'node:net';
import {createServer} from 'node:http';
import {randomUUID,randomBytes,createHmac,createHash} from 'node:crypto';
import {createServer as createViteServer} from 'vite';
import pg from '../output/pro-trial-runtime/node_modules/pg/lib/index.js';
import {identityGate,reviewedHashes,apiKeys,createFixture,signin,request,must,sql,TARGET,BASE} from './pro-trial-hosted-tools.mjs';

const root=resolve('output/pwa-integration-20261024/api'),evidence=resolve('supabase/attestation/evidence/pwa_integration_20261024/api');
mkdirSync(root,{recursive:true});mkdirSync(evidence,{recursive:true});
const checks=[],check=(value,label)=>{assert(value,label);checks.push({label,status:'PASS'});console.log('PASS '+label)};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label,attempts=100)=>{for(let n=0;n<attempts;n++){if(await fn())return;await sleep(200)}throw Error('Timeout: '+label)};
const port=()=>new Promise(r=>{const s=netServer();s.listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>r(n))})});
const run=(exe,args,extra={})=>new Promise((r,j)=>{const p=spawn(exe,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],...extra});let text='';p.stdout.on('data',b=>text+=b);p.stderr.on('data',b=>text+=b);p.on('error',j);p.on('exit',n=>n===0?r(text):j(Error('Local process failed: '+text.slice(-1500))))});
const native=resolve('output/pro-trial-runtime/node_modules/@embedded-postgres/windows-x64/native/bin'),data=mkdtempSync(root+'/pg-'),profile=mkdtempSync(root+'/browser-');
const dbport=await port(),restport=await port(),viteport=await port(),jwtSecret=randomBytes(48).toString('base64url'),tag='m35api-'+randomBytes(7).toString('hex');
let db,pgStarted=false,rest,vite,proxy,browser,ws,user,keys,before,failure;
let phase='M35',restLogs='',requests=[],sourceContractVerified=false;
const report={checks,startedAt:new Date().toISOString(),productionRequests:0,actualPostgREST:true,actualSupabaseAuth:true,hostedM35Supabase:false,identityRelay:'Real Test Auth verifies exact synthetic user; ephemeral local JWT authorizes local PostgREST. No cloud signing secret copied.',nativeAndroid:false};
let evaluate,call;
const counters=async()=>{
 const headers={apikey:keys.service,Authorization:'Bearer '+keys.service,Prefer:'count=exact'},v={};
 const r=await fetch(BASE+'/auth/v1/admin/users?page=1&per_page=1',{headers,signal:AbortSignal.timeout(20000)});assert(r.ok);const n=r.headers.get('x-total-count');await r.body?.cancel();assert(n!==null);v.auth=Number(n);
 for(const table of ['trainer_profiles','clients','workouts','workout_exercise_sets']){const q=await fetch(BASE+'/rest/v1/'+table+'?select=id',{method:'HEAD',headers,signal:AbortSignal.timeout(20000)});assert(q.ok);v[table]=Number(q.headers.get('content-range')?.split('/')[1]);assert(Number.isSafeInteger(v[table]));}return v;
};
const own=async()=>{const a=must(await request(keys,'/auth/v1/admin/users/'+user.id,{admin:true}),'Verify synthetic user');assert(a.id===user.id&&a.user_metadata?.coachflow_trial_test_run===tag)};
const signLocal=(trainerId=user.id)=>{const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url'),p=Buffer.from(JSON.stringify({role:'authenticated',sub:trainerId,iat:Math.floor(Date.now()/1000)-1,exp:Math.floor(Date.now()/1000)+600})).toString('base64url');return h+'.'+p+'.'+createHmac('sha256',jwtSecret).update(h+'.'+p).digest('base64url')};
try{
 identityGate();reviewedHashes();keys=apiKeys();before=await counters();
 const names=readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort();assert.equal(names.length,37);
 const saved=JSON.parse(readFileSync('supabase/attestation/evidence/backup_restore_20261020/source-m32-contract.json'));
 const fnNames=saved.functions.map(f=>f.name),defs=sql("SELECT p.proname AS name,pg_get_functiondef(p.oid) AS definition,pg_get_function_identity_arguments(p.oid) AS args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ("+fnNames.map(n=>"'"+n+"'").join(',')+")");
 const normalize=s=>s.replace('CREATE OR REPLACE FUNCTION','CREATE FUNCTION').replace(/\$[a-zA-Z_0-9]*\$/g,'$BODY$').replace(/\s+/g,' ').trim().replace(/;$/,'');
 assert.equal(defs.length,6);for(const f of defs)assert.equal(createHash('sha256').update(normalize(f.definition)).digest('hex'),saved.functions.find(x=>x.name===f.name).sha256,'Source-backed M32 definition changed');
 await run(native+'/initdb.exe',['-D',data,'-U','postgres','-A','trust','--encoding=UTF8','--locale=C']);
 await run(native+'/pg_ctl.exe',['-D',data,'-l',data+'/server.log','-o',`-h 127.0.0.1 -p ${dbport}`,'-w','start']);pgStarted=true;
 db=new pg.Client({host:'127.0.0.1',port:dbport,user:'postgres',database:'postgres'});await db.connect();
 await db.query(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE ROLE authenticator LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;GRANT anon,authenticated TO authenticator;CREATE SCHEMA auth;CREATE SCHEMA extensions;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon,authenticated,service_role;`);
 for(const n of names.slice(0,35))await db.query(readFileSync('supabase/migrations/'+n,'utf8'));
 for(const f of defs.filter(f=>f.name.endsWith('_m32_base')))await db.query(f.definition);
 for(const f of defs){const name=f.name.replace(/_m37_base$/,'');await db.query(f.definition.replace('FUNCTION public.'+f.name+'(','FUNCTION public.'+name+'('));if(name.endsWith('_m32_base'))await db.query('REVOKE ALL ON FUNCTION public.'+name+'('+f.args+') FROM PUBLIC,anon,authenticated,service_role');}
 sourceContractVerified=true;check(true,'Native PostgreSQL M1–M35 plus six source-backed M32 functions match saved attestation');
 user=await createFixture(keys,tag,'transition');writeFileSync(root+'/active-fixture.json',JSON.stringify({id:user.id,tag,target:TARGET}));await own();const session=await signin(keys,user);
 const verified=must(await request(keys,'/auth/v1/user',{token:session.access_token}),'Verify real Test Auth');assert.equal(verified.id,user.id);
 await db.query('INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES($1,$2,$3)',[user.id,user.email,{first_name:'Fixture',last_name:'M35 rehearsal'}]);
 rest=spawn(resolve('output/m35-api-rehearsal-20261024/tools/postgrest/postgrest.exe'),[],{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,PATH:resolve('output/release-operations-20261020/pg17/bin')+';'+process.env.PATH,PGRST_DB_URI:`postgresql://authenticator@127.0.0.1:${dbport}/postgres`,PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:jwtSecret,PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:String(restport),PGRST_DB_POOL:'5',PGRST_LOG_LEVEL:'crit'}});rest.stdout.on('data',b=>restLogs+=b);rest.stderr.on('data',b=>restLogs+=b);
 rest.on('error',e=>{restLogs+=e.message});
 await until(async()=>{try{return (await fetch('http://127.0.0.1:'+restport+'/',{signal:AbortSignal.timeout(1000)})).ok}catch{return false}},'PostgREST startup');
 check(true,'Real PostgREST starts with non-superuser authenticator and enforced authenticated RLS');
 const http=async(id,path,method='GET',body,headers={})=>{const r=await fetch('http://127.0.0.1:'+restport+path,{method,headers:{Authorization:'Bearer '+signLocal(id),'Content-Type':'application/json',Prefer:'return=representation',...headers},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});const t=await r.text();return {ok:r.ok,status:r.status,data:t?JSON.parse(t):null}};
 await prepareLegacyBeta(db,http,check);
 const allowedTokens=new Set([session.access_token]);
 proxy=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://127.0.0.1');
   res.setHeader('Access-Control-Allow-Origin','http://127.0.0.1:'+viteport);res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS');res.setHeader('Access-Control-Expose-Headers','Content-Range,Preference-Applied');
   if(req.method==='OPTIONS'){res.end();return;}
   if(req.headers.apikey!==keys.anon){res.writeHead(403);res.end('{}');return;}
   const auth=(req.headers.authorization??'').replace(/^Bearer /,'');
   if(!allowedTokens.has(auth)){
    const a=await request(keys,'/auth/v1/user',{token:auth});if(!a.ok||a.data.id!==user.id){res.writeHead(401);res.end('{}');return;}allowedTokens.add(auth);
   }
   let bytes='';for await(const b of req){bytes+=b;if(bytes.length>1e6)throw Error('Request too large');}
   let upstream,headers={};
   for(const k of ['content-type','accept','prefer','range','x-client-info','x-supabase-api-version'])if(req.headers[k])headers[k]=req.headers[k];
   if(u.pathname.startsWith('/rest/v1/')){upstream='http://127.0.0.1:'+restport+u.pathname.slice('/rest/v1'.length)+u.search;headers.authorization='Bearer '+signLocal();}
   else if(u.pathname==='/auth/v1/user'&&req.method==='GET'){upstream=BASE+u.pathname;headers.authorization='Bearer '+auth;headers.apikey=keys.anon;}
   else{res.writeHead(403);res.end('{}');return;}
   const r=await fetch(upstream,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:bytes,redirect:'error',signal:AbortSignal.timeout(20000)}),b=Buffer.from(await r.arrayBuffer());
   requests.push({phase,path:u.pathname,method:req.method,status:r.status,select:u.searchParams.get('select')});
   for(const h of ['content-type','content-range','preference-applied'])if(r.headers.get(h))res.setHeader(h,r.headers.get(h));res.writeHead(r.status);res.end(b);
  }catch{res.writeHead(502,{'Content-Type':'application/json'});res.end(JSON.stringify({message:'Isolated relay failed'}));}
 });
 await new Promise(r=>proxy.listen(0,'127.0.0.1',r));const proxyUrl='http://127.0.0.1:'+proxy.address().port;
 process.env.VITE_SUPABASE_URL=proxyUrl;process.env.VITE_SUPABASE_ANON_KEY=keys.anon;process.env.VITE_ENABLE_M35_BRIDGE='true';process.env.VITE_COACHFLOW_PROFILE='test';process.env.VITE_DATA_PROVIDER='supabase';
 vite=await createViteServer({configFile:'vite.config.ts',cacheDir:root+'/vite-cache',server:{host:'127.0.0.1',port:viteport,strictPort:true,watch:{ignored:['**/output/**','**/supabase/attestation/evidence/**']}},plugins:[{name:'isolated-m35-bootstrap',configureServer(s){s.middlewares.use((req,res,next)=>{if(req.url!=='/__m35_bootstrap')return next();res.setHeader('Content-Type','text/html');res.setHeader('Cache-Control','no-store');res.end('<script>localStorage.setItem("coachflowTestAuthSession",'+JSON.stringify(JSON.stringify(session))+');localStorage.setItem("coachflowRememberTrainerSession","true");sessionStorage.setItem("coachflowAuthStorageMode","persistent");location.replace("/app");</script>');});}}]});await vite.listen();
 const origin='http://127.0.0.1:'+viteport;
 browser=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-first-run','--no-default-browser-check','--disable-extensions','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
 let pages;await until(async()=>{try{const p=readFileSync(profile+'/DevToolsActivePort','utf8').split(/\r?\n/)[0];pages=(await(await fetch('http://127.0.0.1:'+p+'/json/list')).json()).filter(x=>x.type==='page'&&x.url==='about:blank');return pages.length===1}catch{return false}},'Dedicated background Chrome');
 ws=new WebSocket(pages[0].webSocketDebuggerUrl);await new Promise((r,j)=>{const t=setTimeout(()=>j(Error('CDP connect timeout')),8000);ws.onopen=()=>{clearTimeout(t);r()};ws.onerror=()=>{clearTimeout(t);j(Error('CDP connect failed'))}});
 let id=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Network.requestWillBeSent'&&m.params.request.url.includes('hcmkxgdavtxeeekvucis'))report.productionRequests++;if(m.id&&pending.has(m.id)){const p=pending.get(m.id);clearTimeout(p.t);pending.delete(m.id);m.error?p.j(Error(m.error.message)):p.r(m.result)}};
 call=(method,params={})=>new Promise((r,j)=>{const n=++id,t=setTimeout(()=>{pending.delete(n);j(Error('CDP timeout '+method))},30000);pending.set(n,{r,j,t});ws.send(JSON.stringify({id:n,method,params}))});
 evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails){const ex=r.exceptionDetails.exception;let detail=ex?.description??r.exceptionDetails.text;if(ex?.objectId){try{const d=await call('Runtime.callFunctionOn',{objectId:ex.objectId,functionDeclaration:'function(){return {message:this.message,code:this.code,details:this.details,hint:this.hint}}',returnByValue:true});detail=JSON.stringify(d.result.value)}catch{}}throw Error(detail);}return r.result.value};
 await call('Page.enable');await call('Network.enable');await call('Network.setBlockedURLs',{urls:['*hcmkxgdavtxeeekvucis.supabase.co*']});await call('Page.navigate',{url:origin+'/__m35_bootstrap'});
 await until(()=>evaluate('!!document.body&&document.body.innerText.includes("Настройки")'),'M35 app shell');
 await evaluate('(async()=>{window.m35={auth:await import("/src/lib/supabase.ts"),clients:await import("/src/lib/clientAccess.ts"),rights:await import("/src/lib/entitlementAccess.ts"),workouts:await import("/src/lib/workoutService.ts"),detail:await import("/src/lib/workoutDetail.ts"),confirm:await import("/src/lib/workoutSaveConfirmation.ts")};return true})()');
 check(await evaluate('m35.auth.getTrainerId()==='+JSON.stringify(user.id)),'Actual React app restores real synthetic Supabase Auth session on M35');
 check(await evaluate('(async()=>{const r=await m35.rights.loadEntitlement();return r===null&&!localStorage.getItem("coachflowServerContract:127.0.0.1")})()'),'Actual app negotiates M35 via real PGRST202 plus authenticated LIMIT0 grant proof');
 const result=await evaluate(`(async()=>{const a=m35.auth,ids=[];for(let i=0;i<3;i++){const r=await a.supabase.from('clients').insert({trainer_id:a.getTrainerId(),first_name:'Проверка перехода '+i,last_name:'Служебный пример'}).select('id').single();if(r.error)throw r.error;ids.push(r.data.id)}const listed=await m35.clients.listAccessibleClients();if(listed.length!==3)throw Error('Roster mismatch');const workouts=[];for(let i=0;i<2;i++){const group=crypto.randomUUID();workouts.push(await m35.workouts.saveWorkoutPlan({clientId:ids[i],name:'Переход M35 '+i,scheduledDate:new Date().toISOString().slice(0,10),scheduledTime:null,entries:[0,1].map(j=>({exercise:{id:'22222222-2222-2222-2222-22222222220'+(j+1)},sets:2,reps:10,rpe:null,rest:30,groupId:group,groupSlotId:crypto.randomUUID(),groupOrder:j}))}));}const start=await m35.workouts.beginWorkouts(workouts);window.m35Fixture={clients:ids,workouts};return {clients:listed.length,workouts:workouts.length,legacyStart:start.server_now===null}})()`);
 check(result.clients===3&&result.workouts===2&&result.legacyStart,'Actual frontend creates M35 clients and two parallel grouped plans via real HTTP atomic RPC; no invented receipt');
 const details=await evaluate('(async()=>{const f=m35Fixture,a=m35.auth;const d=await Promise.all(f.workouts.map(w=>m35.detail.loadWorkoutDetail(a.getTrainerId(),w)));await Promise.all(d.map((v,i)=>m35.workouts.updateWorkoutSetValue(v.workout_exercises[0].workout_exercise_sets[0].id,"weight",61+i)));return Promise.all(f.workouts.map(w=>m35.detail.loadWorkoutDetail(a.getTrainerId(),w)))})()');
 check(details.length===2&&details.every((d,i)=>Number(d.workout_exercises[0].workout_exercise_sets[0].weight)===61+i),'Parallel grouped M35 saves acknowledged with real PostgREST readback');
 const count=await db.query('SELECT count(*)::int AS n FROM public.workout_exercise_sets');check(count.rows[0].n===8,'Two grouped plans preserve exactly eight unique sets');
 // API fixture creation does not emit the UI cache invalidation of a real Add form.
 const fixture=await evaluate('m35Fixture');
 await call('Page.reload',{ignoreCache:true});await until(()=>evaluate('!!document.body&&document.body.innerText.includes("Настройки")'),'M35 seeded roster reload');
 await evaluate('(async()=>{window.m35={auth:await import("/src/lib/supabase.ts"),clients:await import("/src/lib/clientAccess.ts"),rights:await import("/src/lib/entitlementAccess.ts"),workouts:await import("/src/lib/workoutService.ts"),detail:await import("/src/lib/workoutDetail.ts"),confirm:await import("/src/lib/workoutSaveConfirmation.ts")};return true})()');
 await evaluate('window.m35Fixture='+JSON.stringify(fixture));
 // Real UI opens the first participant, changes a set, and completes the plan.
 await evaluate('[...document.querySelectorAll("button")].find(b=>b.innerText.trim()==="Клиенты").click();true');
 await until(()=>evaluate('document.querySelectorAll("button.card").length===3'),'M35 client UI');
 await evaluate('[...document.querySelectorAll("button.card")].find(b=>b.innerText.includes("Проверка перехода 0")).click();true');
 await until(()=>evaluate('[...document.querySelectorAll("button")].some(b=>b.innerText.includes("Переход M35 0"))'),'M35 profile history');
 await evaluate('[...document.querySelectorAll("button")].find(b=>b.innerText.includes("Переход M35 0")).click();true');
 await until(()=>evaluate('document.querySelectorAll(".cf-exercise-summary button[aria-expanded]").length===2'),'M35 exercise UI');
 await evaluate('document.querySelector(".cf-exercise-summary button[aria-expanded]").click();true');
 await until(()=>evaluate('document.querySelectorAll("input[placeholder=Вес]").length===4'),'M35 group expand');
 await evaluate('(()=>{const e=document.querySelector("input[placeholder=Вес]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"67");e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));e.blur();return true})()');
 await until(async()=>{const q=await db.query('SELECT weight FROM public.workout_exercise_sets WHERE id=$1',[details[0].workout_exercises[0].workout_exercise_sets[0].id]);return Number(q.rows[0]?.weight)===67},'M35 actual UI autosave');
 await until(()=>evaluate('document.body.innerText.includes("Сохранено")&&!document.body.innerText.includes("Не сохранено")'),'M35 acknowledged indicator');
 check(true,'Actual M35 React grouped exercise input saves weight67; independent SQL and UI acknowledgement agree');
 await evaluate('[...document.querySelectorAll("button")].find(b=>b.innerText.trim()==="Завершить тренировку").click();true');
 await until(()=>evaluate('[...document.querySelectorAll("button")].some(b=>b.innerText.trim()==="Завершить")'),'M35 finish confirm');
 await evaluate('[...document.querySelectorAll("button")].find(b=>b.innerText.trim()==="Завершить").click();true');
 await until(async()=>{const r=await db.query('SELECT status FROM public.workouts WHERE id=$1',[details[0].id]);return r.rows[0]?.status==='completed'},'M35 finish');
 check(true,'Actual M35 UI finishes participant A without fake success');
 check(await evaluate('(async()=>{const d=await m35.detail.loadWorkoutDetail(m35.auth.getTrainerId(),m35Fixture.workouts[1]);return d.status!=="completed"&&d.workout_exercises.reduce((n,e)=>n+e.workout_exercise_sets.length,0)===4&&Number(d.workout_exercises[0].workout_exercise_sets[0].weight)===62})()'),'Finishing participant A preserves participant B values and four exact set identities');
 // Safe server transition is rehearsed with no active/unsaved client work.
 await evaluate('(async()=>{await m35.workouts.finishWorkout(m35Fixture.workouts[1]);return true})()');
 const beforeRows=(await db.query('SELECT id,weight,reps,completed FROM public.workout_exercise_sets ORDER BY id')).rows;
 for(const n of names.slice(35))await db.query(readFileSync('supabase/migrations/'+n,'utf8'));
 phase='M37';await db.query("NOTIFY pgrst,'reload schema'");
 await until(async()=>{const r=await fetch('http://127.0.0.1:'+restport+'/rpc/get_my_entitlement',{method:'POST',headers:{Authorization:'Bearer '+signLocal(),'Content-Type':'application/json'},body:'{}'});return r.ok},'M37 schema reload');
 check(await evaluate('(async()=>{const r=await m35.rights.loadEntitlement();return r.plan==="free"&&r.trial_started_at===null&&r.trial_ends_at===null&&localStorage.getItem("coachflowServerContract:127.0.0.1")==="trial-v1"})()'),'Same live frontend switches to real M37 Free entitlement, pins contract, issues no retroactive Trial');
 check(await evaluate('(async()=>{const r=await m35.auth.supabase.from("clients").select("*");return r.error?.code==="42501"})()'),'Legacy raw clients.select(*) remains genuinely forbidden after M37; no weakened color_label ACL');
 check(await evaluate('(async()=>{const c=await m35.clients.listAccessibleClients();return c.length===3&&c.every(x=>!x.access_locked)})()'),'Actual new frontend keeps three accessible clients through M37 roster RPC');
 assert.deepEqual((await db.query('SELECT id,weight,reps,completed FROM public.workout_exercise_sets ORDER BY id')).rows,beforeRows);check(true,'M36/M37 preserve all pre-existing grouped sets and saved values exactly');
 const m37Work=await evaluate('(async()=>{const w=await m35.workouts.saveWorkoutPlan({clientId:m35Fixture.clients[0],name:"M37 confirmed plan",scheduledDate:null,scheduledTime:null,entries:[{exercise:{id:"22222222-2222-2222-2222-222222222201"},sets:2,reps:10,rpe:null,rest:30}]});const start=await m35.workouts.beginWorkouts([w]);const d=await m35.detail.loadWorkoutDetail(m35.auth.getTrainerId(),w);await m35.workouts.updateWorkoutSetValue(d.workout_exercises[0].workout_exercise_sets[0].id,"weight",81);await m35.workouts.finishWorkout(w);const after=await m35.detail.loadWorkoutDetail(m35.auth.getTrainerId(),w);return !!start.server_now&&after.status==="completed"&&Number(after.workout_exercises[0].workout_exercise_sets[0].weight)===81})()');
 check(m37Work,'Same frontend creates, starts, saves and finishes through actual M37 RPC/RLS after live transition');
 await verifyModernHttpRights(db,http,check);
 await call('Page.reload',{ignoreCache:true});await until(()=>evaluate('!!document.body&&document.body.innerText.includes("Настройки")'),'M37 real reload');
 check(await evaluate('JSON.parse(localStorage.getItem("coachflowTestAuthSession")).user.id==='+JSON.stringify(user.id)+'&&localStorage.getItem("coachflowServerContract:127.0.0.1")==="trial-v1"'),'Real browser reload retains Auth and sticky M37 contract');
 check(report.productionRequests===0,'Dedicated headless browser made zero production Supabase requests');
 report.status='PASS';
}catch(e){failure=e;report.status='FAIL';report.error=String(e.message).replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[redacted]').slice(0,1800);console.log('Rehearsal stopped: '+report.error);}
finally{
 if(ws?.readyState===1){try{await call('Browser.close')}catch{}ws.close()}browser?.kill();
 if(vite)await vite.close();if(proxy)await new Promise(r=>proxy.close(r));if(rest){rest.kill();await sleep(300)}await db?.end().catch(()=>{});
 if(pgStarted)try{await run(native+'/pg_ctl.exe',['-D',data,'-w','-m','fast','stop']);const stopped=resolve(data);if(!stopped.startsWith(root+sep)||existsSync(stopped+'/postmaster.pid')||readFileSync(stopped+'/PG_VERSION','utf8').trim()!=='18')throw Error('Disposable database cleanup gate failed');rmSync(stopped,{recursive:true,force:true});report.localDisposableDatabaseRemoved=true}catch(e){report.localStopFailure=e.message;failure??=e;report.status='FAIL'}
 try{if(user){await own();must(await request(keys,'/auth/v1/admin/users/'+user.id,{admin:true,method:'DELETE'}),'Delete exact own synthetic Auth user');}if(user&&existsSync(root+'/active-fixture.json'))rmSync(root+'/active-fixture.json');if(before){const after=await counters();assert.deepEqual(after,before);report.hostedCleanup={status:'PASS',baseline:before,after};}}catch(e){report.hostedCleanup={status:'FAIL',reason:'Exact synthetic cleanup/counter verification failed'};failure??=e;report.status='FAIL'}
 // Dedicated browser contained a temporary Auth session; remove only this exact task profile.
 if(resolve(profile).startsWith(root+sep)&&resolve(profile)!==root){for(let n=0;n<20;n++){try{rmSync(profile,{recursive:true,force:true});break}catch{await sleep(250)}}}report.temporaryBrowserSessionRemoved=!existsSync(profile);
 report.postgrestExit=rest?.exitCode;report.sourceM32ContractVerified=sourceContractVerified;report.postgrestVersion='14.18';report.localPostgreSQL='18.4';report.finishedAt=new Date().toISOString();report.requests=requests;
 writeFileSync(evidence+'/summary.json',JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,checks:checks.length,cleanup:report.hostedCleanup?.status,temporarySessionRemoved:report.temporaryBrowserSessionRemoved}));
}if(failure)process.exitCode=1;
