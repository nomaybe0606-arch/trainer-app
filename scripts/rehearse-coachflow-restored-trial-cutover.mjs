import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {connect,seal,EVIDENCE,TARGET} from './lib/coachflow-restore-access.mjs';
let client;
try{
 const integrity=JSON.parse(readFileSync(EVIDENCE+'/restore-integrity.json','utf8'));if(integrity.status!=='PASS'||integrity.targetRef!==TARGET)throw Error('Verified restore gate failed');
 const manifest=JSON.parse(readFileSync('supabase/rehearsal/pro-trial-test/manifest.json','utf8'));
 for(const m of manifest.migrations)if(createHash('sha256').update(readFileSync('supabase/migrations/'+m.file)).digest('hex')!==m.sha256)throw Error('Canonical migration hash changed');
 const access=await connect('target');client=access.client;if(access.options.ref!==TARGET)throw Error('Test ref gate failed');
 const cutover=readFileSync('supabase/cutover/20261015120000_pro_trial_pending_apply.sql','utf8');
 if(!cutover.startsWith('-- HOLD:')||!cutover.includes('Expected exact M1-M35 ledger'))throw Error('Pending-only bundle gate failed');
 await client.query(cutover);
 const {rows:[rights]}=await client.query(`SELECT count(*)::int AS entitlements,count(*) FILTER(WHERE policy_version='legacy')::int AS legacy,count(*) FILTER(WHERE trial_started_at IS NOT NULL OR trial_ends_at IS NOT NULL)::int AS retroactive_trials,count(*) FILTER(WHERE trainer_id='2e4e401d-e804-438e-ad89-40d616e3dda4' AND pro_source='beta' AND pro_valid_until IS NULL)::int AS permanent_beta FROM public.trainer_entitlements`);
 const {rows:[acl]}=await client.query("SELECT has_column_privilege('authenticated','public.clients','color_label','SELECT') AS raw_color_select,has_table_privilege('authenticated','public.trainer_entitlements','UPDATE') AS entitlement_update,(SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.clients'::regclass,'public.workouts'::regclass,'public.workout_exercise_sets'::regclass)) AS rls_enabled,(SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS migrations");
 if(rights.entitlements!==integrity.tableChecks.find(t=>t.schema==='auth'&&t.table==='users').count||rights.legacy!==rights.entitlements||rights.retroactive_trials!==0||rights.permanent_beta!==1||acl.raw_color_select||acl.entitlement_update||!acl.rls_enabled||acl.migrations!==37)throw Error('Existing rights/security preservation failed');
 const report={status:'PASS M36/M37 restored-data rehearsal',targetRef:TARGET,at:new Date().toISOString(),rights,acl,sourceMigrationsApplied:false,canonicalFilesUnchanged:true,clientHistoryIntegrityRequiresPostMigrationCheck:true};
 writeFileSync(EVIDENCE+'/restored-cutover.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await client?.query('ROLLBACK').catch(()=>{});seal('cutover-failure',{message:e.message,code:e.code});console.log(JSON.stringify({status:'FAIL Test cutover rehearsal',code:e.code??e.name,detailsEncrypted:true,productionMigrationsApplied:false}));process.exitCode=1;}finally{await client?.end().catch(()=>{});}
