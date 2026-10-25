import assert from 'node:assert/strict';
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {build} from 'esbuild';
import {openTestDb} from './pro-trial-test-db.mjs';
const out='supabase/attestation/evidence/release_review_20261025';mkdirSync(out,{recursive:true});
const compiled=await build({entryPoints:['src/lib/serverCompatibility.ts'],bundle:true,write:false,format:'esm',platform:'node'});
const mod=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const db=await openTestDb(),checks=[];const check=(v,label)=>{assert(v,label);checks.push({label,status:'PASS'});};
const beta='2e4e401d-e804-438e-ad89-40d616e3dda4',free='b3500000-0000-4000-8000-000000000001';let who=beta,scope=0;
const storage={values:new Map(),getItem(k){return this.values.get(k)??null},setItem(k,v){this.values.set(k,v)}};
let proofCalls=0;
const missing={data:null,error:{code:'PGRST202',message:'Could not find public.get_my_entitlement in schema cache'}};
const options=(extra={})=>({trainerId:who,scope:'isolated-'+(++scope),enabled:true,storage,current:()=>true,read:async()=>missing,probeLegacy:async()=>{proofCalls++;return {data:[],error:null}},...extra});
try{
 await db.exec("CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE SCHEMA extensions;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;");
 const names=readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort();assert.equal(names.length,39);
 for(const n of names.slice(0,35))await db.exec(readFileSync('supabase/migrations/'+n,'utf8').replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/g,''));
 await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2),($3,$4)',[beta,'beta@isolated.test',free,'free@isolated.test']);
 const as=async id=>{await db.exec("RESET ROLE;SELECT set_config('request.jwt.claim.sub','"+id+"',false);SET ROLE authenticated;")};await as(beta);
 const probe=async()=>{proofCalls++;try{return {data:(await db.query('SELECT id,color_label FROM public.clients LIMIT 0')).rows,error:null}}catch(e){return {data:null,error:{code:e.code,message:'Legacy permission refused'}}}};
 const legacy=options({probeLegacy:probe});check(await mod.negotiateServerContract(legacy)===null,'M35 real SQL column permission accepts legacy without invented entitlement');check(mod.hasVerifiedLegacyPro(beta)&&!mod.hasVerifiedLegacyPro(free),'M35 keeps only existing beta preview allowlist');
 who=free;await as(free);check(await mod.negotiateServerContract(options({probeLegacy:probe}))===null&&!mod.hasVerifiedLegacyPro(free),'M35 Free remains Free without retro Trial');
 let n=proofCalls;await assert.rejects(()=>mod.negotiateServerContract(options({enabled:false})));check(proofCalls===n,'Bridge disabled by default never probes or downgrades');
 for(const error of [{code:'42501',message:'denied'},{code:'PGRST301',message:'expired'},{code:'PGRST202',message:'other_function'},{code:'NETWORK',message:'offline'}]){n=proofCalls;await assert.rejects(()=>mod.negotiateServerContract(options({read:async()=>({data:null,error})})));check(proofCalls===n,'No legacy fallback for '+error.code+' '+error.message);}
 await assert.rejects(()=>mod.negotiateServerContract(options({read:async()=>{throw Error('timeout')}})));check(true,'Transport exception does not become M35');
 await assert.rejects(()=>mod.negotiateServerContract(options({current:()=>false})));check(true,'Changed authenticated identity rejected');
 await assert.rejects(()=>mod.negotiateServerContract(options({probeLegacy:async()=>({data:[{color_label:'forbidden'}],error:null})})));check(true,'Probe returning any Pro row is rejected');
 await assert.rejects(()=>mod.negotiateServerContract(options({read:async()=>({data:{trainer_id:free,plan:'pro',server_now:'invalid'},error:null})})));check(true,'Malformed entitlement rejected without fallback');
 await db.exec('RESET ROLE');for(const name of names.slice(35))await db.exec(readFileSync('supabase/migrations/'+name,'utf8'));await as(free);
 const got=(await db.query('SELECT public.get_my_entitlement() AS value')).rows[0].value;
 const modern=options({scope:legacy.scope,read:async()=>({data:got,error:null}),probeLegacy:probe});
 check((await mod.negotiateServerContract(modern)).plan==='free','Same isolated database transitions M35 to M39 with real server entitlement');
 check(got.trial_started_at===null&&got.trial_ends_at===null,'Existing M35 Free account receives no retroactive Trial');
 n=proofCalls;await assert.rejects(()=>mod.negotiateServerContract({...modern,read:async()=>missing}));check(proofCalls===n,'Persisted backend pin blocks fallback after successful M37');
 const denied=await probe();check(denied.error?.code==='42501','M37 actual column ACL denies LIMIT0 color probe even with no returned data');
 await assert.rejects(()=>mod.negotiateServerContract(options({probeLegacy:probe})));check(true,'Fresh device with stale RPC cache cannot downgrade M37');
 // Concurrent legacy lookup began before upgrade; modern result wins permanently.
 let release,started;const waiting=new Promise(r=>{started=r});const race=options({probeLegacy:async()=>{started();return new Promise(r=>{release=r})}});const pending=mod.negotiateServerContract(race);await waiting;
 await mod.negotiateServerContract({...race,read:async()=>({data:got,error:null})});release({data:[],error:null});await assert.rejects(()=>pending);check(true,'Concurrent M37 result blocks older delayed M35 probe');
 const newId='b3500000-0000-4000-8000-000000000002';await db.exec('RESET ROLE');await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[newId,'new@isolated.test']);await as(newId);const trial=(await db.query('SELECT public.get_my_entitlement() AS value')).rows[0].value;check(trial.source==='trial'&&Date.parse(trial.trial_ends_at)-Date.parse(trial.trial_started_at)===14*86400000,'M37 new registration still receives exactly fourteen server days');
 writeFileSync(out+'/negotiation-m35-m39.json',JSON.stringify({status:'PASS',checks,database:'isolated PGlite PostgreSQL',actualSupabaseAuth:false,productionRequests:0,historicalMigrationsChanged:false},null,2));console.log('M35→M39 transition + real PostgreSQL column ACL checks PASS: '+checks.length);
}finally{await db.close()}
