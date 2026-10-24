import {writeFileSync,readFileSync,existsSync} from 'node:fs';
import {connect,seal,decrypt,PRIVATE,EVIDENCE,TARGET} from './lib/coachflow-restore-access.mjs';
import {apiKeys,request} from './pro-trial-hosted-tools.mjs';
let client;
try{
 const backup=JSON.parse(readFileSync(EVIDENCE+'/protected-backup.json','utf8'));if(!backup.encryptionRoundtripVerified)throw Error('Backup verification gate failed');
 const access=await connect('target');client=access.client;if(access.options.ref!==TARGET)throw Error('Test identity gate failed');
 const {rows:[before]}=await client.query("SELECT rolconfig FROM pg_roles WHERE rolname='authenticator'");
 const previous=(before.rolconfig??[]).find(x=>x.startsWith('pgrst.db_pre_request='))??null;
 const {rows:realtime}=await client.query("SELECT pubname,schemaname,tablename FROM pg_publication_tables WHERE schemaname='public' ORDER BY pubname,tablename");
 if(existsSync(PRIVATE+'/test-api-quarantine.dpapi')){if(decrypt('test-api-quarantine').ref!==TARGET)throw Error('Stored quarantine identity mismatch');}
 else seal('test-api-quarantine',{ref:TARGET,previousPreRequest:previous,realtime,at:new Date().toISOString()});
 await client.query('BEGIN');
 await client.query(`CREATE SCHEMA IF NOT EXISTS coachflow_restore_guard;
 REVOKE ALL ON SCHEMA coachflow_restore_guard FROM PUBLIC,anon,authenticated;
 GRANT USAGE ON SCHEMA coachflow_restore_guard TO anon,authenticated,service_role;
 CREATE OR REPLACE FUNCTION coachflow_restore_guard.block_api() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Isolated backup restore in progress'; END $$;
 REVOKE ALL ON FUNCTION coachflow_restore_guard.block_api() FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION coachflow_restore_guard.block_api() TO anon,authenticated,service_role;
 ALTER ROLE authenticator SET pgrst.db_pre_request='coachflow_restore_guard.block_api';
 NOTIFY pgrst,'reload config';`);
 const qi=s=>'"'+s.replaceAll('"','""')+'"';
 for(const p of realtime)await client.query(`ALTER PUBLICATION ${qi(p.pubname)} DROP TABLE ${qi(p.schemaname)}.${qi(p.tablename)}`);
 await client.query('COMMIT');
 const keys=apiKeys();let proof;
 for(let n=0;n<15;n++){proof=await request(keys,'/rest/v1/exercise_library?select=id&limit=1');if([401,403].includes(proof.status)&&proof.data?.message==='Isolated backup restore in progress')break;await new Promise(r=>setTimeout(r,500));}
 if(![401,403].includes(proof.status)||proof.data?.message!=='Isolated backup restore in progress')throw Error('PostgREST guard did not become active; copying is forbidden');
 const {rows:[remaining]}=await client.query("SELECT count(*)::int n FROM pg_publication_tables WHERE schemaname='public'");if(remaining.n!==0)throw Error('Realtime isolation failed');
 const report={status:'PASS Test API quarantine',ref:TARGET,authDisabled:true,postgrestGuardConfirmedHTTP:proof.status,realDataCopied:false,realtimePublicTableCount:remaining.n,productionChanged:false};
 writeFileSync(EVIDENCE+'/target-quarantine.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await client?.query('ROLLBACK').catch(()=>{});seal('target-quarantine-failure',{message:e.message,code:e.code,stderr:e.stderr?.toString()});console.log(JSON.stringify({status:'FAIL Test quarantine; do not copy',code:e.code??e.name,detailsEncrypted:true}));process.exitCode=1;}finally{await client?.end().catch(()=>{});}
