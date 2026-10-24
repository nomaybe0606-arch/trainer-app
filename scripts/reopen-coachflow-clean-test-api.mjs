import {readFileSync,writeFileSync} from 'node:fs';
import {connect,decrypt,seal,EVIDENCE,TARGET} from './lib/coachflow-restore-access.mjs';
import {apiKeys,request} from './pro-trial-hosted-tools.mjs';
let client;
try{
 const clean=JSON.parse(readFileSync(EVIDENCE+'/clean-test-baseline.json','utf8')),contract=JSON.parse(readFileSync(EVIDENCE+'/source-m32-contract.json','utf8'));
 if(clean.targetRef!==TARGET||clean.sourceRecordsRetained||!contract.status.startsWith('PASS'))throw Error('Clean Test contract gate failed');
 const state=decrypt('test-api-quarantine');if(state.ref!==TARGET)throw Error('Quarantine state identity failed');
 const access=await connect('target');client=access.client;
 const{rows:[r]}=await client.query('SELECT (SELECT count(*) FROM auth.users)+(SELECT count(*) FROM public.clients)+(SELECT count(*) FROM public.workouts)+(SELECT count(*) FROM public.trainer_profiles) AS private_rows');if(Number(r.private_rows)!==0)throw Error('Refusing to reopen API with real rows');
 await client.query('BEGIN');
 if(state.previousPreRequest){const value=state.previousPreRequest.slice('pgrst.db_pre_request='.length);await client.query("ALTER ROLE authenticator SET pgrst.db_pre_request='"+value.replaceAll("'","''")+"'");}
 else await client.query('ALTER ROLE authenticator RESET pgrst.db_pre_request');
 const qi=x=>'"'+x.replaceAll('"','""')+'"';
 for(const pub of state.realtime)await client.query(`ALTER PUBLICATION ${qi(pub.pubname)} ADD TABLE ${qi(pub.schemaname)}.${qi(pub.tablename)}`);
 await client.query("NOTIFY pgrst,'reload config';NOTIFY pgrst,'reload schema';COMMIT");
 let http;const keys=apiKeys();for(let n=0;n<20;n++){http=await request(keys,'/rest/v1/exercise_library?select=id&limit=1',{admin:true});if(http.status===200)break;await new Promise(r=>setTimeout(r,500));}
 if(http.status!==200)throw Error('Original Test API configuration did not become ready');
 await client.query('DROP SCHEMA coachflow_restore_guard CASCADE');
 const report={status:'PASS original Test API configuration restored after real-copy purge',targetRef:TARGET,at:new Date().toISOString(),privateRows:0,postgrestSmokeHTTP:http.status,originalRealtimeMembershipsRestored:state.realtime.length,restoreGuardRemoved:true,productionChanged:false};
 writeFileSync(EVIDENCE+'/test-api-reopened.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await client?.query('ROLLBACK').catch(()=>{});seal('reopen-test-failure',{message:e.message,code:e.code});console.log(JSON.stringify({status:'FAIL Test API reopen',code:e.code??e.name,detailsEncrypted:true}));process.exitCode=1;}finally{await client?.end().catch(()=>{});}
