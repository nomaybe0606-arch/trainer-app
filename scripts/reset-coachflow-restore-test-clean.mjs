import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {connect,decrypt,seal,EVIDENCE,TARGET} from './lib/coachflow-restore-access.mjs';
const qi=x=>'"'+x.replaceAll('"','""')+'"';let client;
try{
 const proof=JSON.parse(readFileSync(EVIDENCE+'/restored-cutover-data.json','utf8'));if(proof.targetRef!==TARGET||proof.status!=='PASS'||!proof.originalDataUnchanged)throw Error('Post-cutover integrity gate failed');
 const manifest=decrypt('backup-manifest'),access=await connect('target');client=access.client;
 if(access.options.ref!==TARGET)throw Error('Exact Test ref gate failed');
 const {rows:[guard]}=await client.query("SELECT rolconfig @> ARRAY['pgrst.db_pre_request=coachflow_restore_guard.block_api']::text[] AS guarded FROM pg_roles WHERE rolname='authenticator'");if(!guard.guarded)throw Error('Test API quarantine must remain active');
 await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='10s';SET LOCAL statement_timeout='120s';SET LOCAL session_replication_role=replica");
 await client.query(`DROP SCHEMA coachflow_private CASCADE;
 DO $$ DECLARE item record; BEGIN
 FOR item IN SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('v','m') LOOP EXECUTE format('DROP %s IF EXISTS public.%I CASCADE',CASE WHEN item.relkind='m' THEN 'MATERIALIZED VIEW' ELSE 'VIEW' END,item.relname); END LOOP;
 FOR item IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') LOOP EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE',item.relname); END LOOP;
 FOR item IN SELECT p.proname,p.prokind,pg_get_function_identity_arguments(p.oid) args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p','w') LOOP EXECUTE format('DROP %s IF EXISTS public.%I(%s) CASCADE',CASE WHEN item.prokind='p' THEN 'PROCEDURE' ELSE 'FUNCTION' END,item.proname,item.args); END LOOP;
 END $$;`);
 const auth=manifest.tables.filter(t=>t.schema==='auth'&&t.name!=='schema_migrations').map(t=>'auth.'+qi(t.name));
 await client.query('TRUNCATE TABLE '+auth.join(',')+' CONTINUE IDENTITY CASCADE');
 await client.query(`TRUNCATE supabase_migrations.schema_migrations;SET LOCAL session_replication_role=origin;SET LOCAL search_path=public,extensions;
 ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon,authenticated,service_role;`);
 const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort();if(files.length!==37)throw Error('Expected exact canonical 37 migrations');
 for(const file of files){
  const source=readFileSync('supabase/migrations/'+file,'utf8');if(/^\s*(?:BEGIN|COMMIT|ROLLBACK);/m.test(source))throw Error('Nested transaction boundary not allowed');
  await client.query(source);const version=file.split('_')[0],name=file.slice(version.length+1,-4);
  await client.query('INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES($1,$2,$3)',[version,name,[source]]);
 }
 const {rows:[empty]}=await client.query(`SELECT (SELECT count(*)::int FROM auth.users) AS auth_users,(SELECT count(*)::int FROM auth.identities) AS identities,(SELECT count(*)::int FROM auth.sessions) AS sessions,(SELECT count(*)::int FROM auth.refresh_tokens) AS refresh_tokens,(SELECT count(*)::int FROM public.trainer_profiles) AS profiles,(SELECT count(*)::int FROM public.clients) AS clients,(SELECT count(*)::int FROM public.workouts) AS workouts,(SELECT count(*)::int FROM public.feedback) AS feedback,(SELECT count(*)::int FROM public.exercise_library WHERE trainer_id IS NOT NULL) AS owned_exercises,(SELECT count(*)::int FROM public.workout_templates WHERE trainer_id IS NOT NULL OR NOT is_global) AS owned_templates,(SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS migrations`);
 if(Object.entries(empty).some(([k,v])=>k==='migrations'?v!==37:v!==0))throw Error('Clean synthetic baseline validation failed');
 await client.query("NOTIFY pgrst,'reload schema';COMMIT");
 const report={status:'PASS real copies removed; canonical clean Test M1-M37 rebuilt',targetRef:TARGET,at:new Date().toISOString(),counts:empty,sourceRecordsRetained:false,onlyCanonicalSeedDataRetained:true,authStillDisabled:true,apiStillQuarantined:true,sourceUnchanged:true};
 writeFileSync(EVIDENCE+'/clean-test-baseline.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await client?.query('ROLLBACK').catch(()=>{});seal('clean-test-failure',{message:e.message,code:e.code});console.log(JSON.stringify({status:'FAIL clean Test rebuild',code:e.code??e.name,detailsEncrypted:true,apiMustRemainQuarantined:true}));process.exitCode=1;}finally{await client?.end().catch(()=>{});}
