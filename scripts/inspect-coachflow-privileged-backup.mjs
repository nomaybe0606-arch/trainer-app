import {writeFileSync} from 'node:fs';
import {connect,EVIDENCE,SOURCE} from './lib/coachflow-restore-access.mjs';
let client;
try{
 const access=await connect('source');client=access.client;
 await client.query('BEGIN READ ONLY');
 const {rows:[counts]}=await client.query("SELECT (SELECT count(*)::int FROM auth.users) AS auth_users,(SELECT count(*)::int FROM supabase_migrations.schema_migrations) AS migrations,(SELECT jsonb_agg(nspname ORDER BY nspname) FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname<>'information_schema') AS schemas");
 await client.query('ROLLBACK');
 const report={status:'PASS source privileged connection used read-only',ref:SOURCE,tlsVerified:true,identity:access.identity,counts,sourceDmlOrDdlExecuted:false};
 writeFileSync(EVIDENCE+'/source-privileged-access.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){console.log(JSON.stringify({status:'BLOCKED source preflight',code:e.code??e.name,category:/password|secret/i.test(e.message)?'authentication':/timeout/i.test(e.message)?'timeout':'permissions/connection',detailsSuppressed:true}));process.exitCode=1;}finally{await client?.end().catch(()=>{});}
