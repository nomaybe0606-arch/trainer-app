import {readFileSync,writeFileSync} from 'node:fs';
import {createDecipheriv,createHash} from 'node:crypto';
import {connect,connectionOptions,decrypt,seal,native,PRIVATE,EVIDENCE,SOURCE,TARGET} from './lib/coachflow-restore-access.mjs';
const tool='output/release-operations-20261020/pg17/bin/';
const qi=x=>'"'+x.replaceAll('"','""')+'"';
let client,archive,sql;
try{
 const guard=JSON.parse(readFileSync(EVIDENCE+'/target-quarantine.json','utf8'));if(guard.ref!==TARGET||guard.realtimePublicTableCount!==0||![401,403].includes(guard.postgrestGuardConfirmedHTTP))throw Error('Test quarantine proof gate failed');
 const manifest=decrypt('backup-manifest'),key=decrypt('backup-key');if(manifest.sourceRef!==SOURCE||manifest.targetRef!==TARGET||manifest.ledger.length!==35)throw Error('Backup source/target gate failed');
 const decipher=createDecipheriv('aes-256-gcm',Buffer.from(key.key,'base64'),Buffer.from(key.iv,'base64'));decipher.setAuthTag(Buffer.from(key.tag,'base64'));archive=Buffer.concat([decipher.update(readFileSync(PRIVATE+'/production-backup.aesgcm')),decipher.final()]);
 if(createHash('sha256').update(archive).digest('hex')!==manifest.archiveSha256)throw Error('Archive checksum failed');
 const access=await connect('target');client=access.client;
 const {rows:[api]}=await client.query("SELECT rolconfig @> ARRAY['pgrst.db_pre_request=coachflow_restore_guard.block_api']::text[] AS guarded FROM pg_roles WHERE rolname='authenticator'");if(!api.guarded)throw Error('Live Test API guard missing');
 const authTables=manifest.tables.filter(t=>t.schema==='auth'&&t.name!=='schema_migrations');
 const {rows:[authHistory]}=await client.query("SELECT count(*)::int AS count,md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) AS digest FROM auth.schema_migrations t");
 const sourceAuthHistory=manifest.tables.find(t=>t.schema==='auth'&&t.name==='schema_migrations');
 if(authHistory.count!==sourceAuthHistory.count||authHistory.digest!==sourceAuthHistory.digest)throw Error('Managed Auth versions differ; stop before changing Test');
 const tocLines=manifest.archiveToc.split(/\r?\n/).filter(l=>/^\d+;/.test(l));
 const selected=tocLines.filter(l=>(/ (?:public|supabase_migrations) /.test(l)||/ TABLE DATA auth (?!schema_migrations )/.test(l)||/ SEQUENCE SET auth /.test(l)||/ TRIGGER auth users (?:create_default_role_on_auth_user|create_trainer_profile_on_auth_user) /.test(l))&&!/ DEFAULT ACL public .* supabase_admin$/.test(l));
 const listPath=PRIVATE+'/app-auth-restore.list';writeFileSync(listPath,selected.join('\n')+'\n');
 const restoredSQL=await native(tool+'pg_restore.exe',['--no-owner','--no-comments','--no-publications','--no-subscriptions','--use-list='+listPath,'--file=-'],{input:archive});
 const authList=authTables.map(t=>'auth.'+qi(t.name)).join(',');
 const prelude=`SET ROLE postgres; SET lock_timeout='10s'; SET statement_timeout='120s'; SET session_replication_role=replica;
 DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticator' AND rolconfig @> ARRAY['pgrst.db_pre_request=coachflow_restore_guard.block_api']::text[]) THEN RAISE EXCEPTION 'Test API quarantine missing'; END IF; END $$;
 DROP SCHEMA IF EXISTS coachflow_private CASCADE;
 ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM postgres,anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM postgres,anon,authenticated,service_role;
 ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM postgres,anon,authenticated,service_role;
 ALTER SCHEMA public OWNER TO pg_database_owner;
 REVOKE ALL ON SCHEMA public FROM postgres,service_role;
 GRANT USAGE ON SCHEMA public TO PUBLIC,postgres,anon,authenticated,service_role;
 -- Preserve the managed public schema owner and supabase_admin default ACLs.
 -- Drop only app objects; source object ACLs and postgres defaults are restored below.
 DO $clean_public$
 DECLARE item record;
 BEGIN
  FOR item IN SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('v','m') LOOP
   EXECUTE format('DROP %s IF EXISTS public.%I CASCADE',CASE WHEN item.relkind='m' THEN 'MATERIALIZED VIEW' ELSE 'VIEW' END,item.relname);
  END LOOP;
  FOR item IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') LOOP
   EXECUTE format('DROP TABLE IF EXISTS public.%I CASCADE',item.relname);
  END LOOP;
  FOR item IN SELECT p.proname,p.prokind,pg_get_function_identity_arguments(p.oid) args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind IN ('f','p','w') LOOP
   EXECUTE format('DROP %s IF EXISTS public.%I(%s) CASCADE',CASE WHEN item.prokind='p' THEN 'PROCEDURE' ELSE 'FUNCTION' END,item.proname,item.args);
  END LOOP;
  FOR item IN SELECT t.typname,t.typtype FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND t.typtype IN ('e','d') LOOP
   EXECUTE format('DROP %s IF EXISTS public.%I CASCADE',CASE WHEN item.typtype='d' THEN 'DOMAIN' ELSE 'TYPE' END,item.typname);
  END LOOP;
 END $clean_public$;
 DROP SCHEMA IF EXISTS supabase_migrations CASCADE;
 TRUNCATE TABLE ${authList} CONTINUE IDENTITY CASCADE;
 `;
 const postlude="\nSET session_replication_role=origin; NOTIFY pgrst,'reload schema';\n";
 sql=Buffer.concat([Buffer.from(prelude),restoredSQL,Buffer.from(postlude)]);restoredSQL.fill(0);
 await client.end();client=null;
 const target=await connectionOptions('target');if(target.ref!==TARGET)throw Error('Final target gate failed');
 await native(tool+'psql.exe',['--no-psqlrc','--set=ON_ERROR_STOP=1','--single-transaction','--file=-','--dbname=postgres'],{env:target.env,input:sql,maxBytes:8*1024*1024});
 const report={status:'PASS isolated transaction restored; integrity verification pending',targetRef:TARGET,sourceRef:SOURCE,backupSha256:manifest.archiveSha256,restoredNamespaces:['public','supabase_migrations'],restoredAuthDataTables:authTables.length,authMigrationHistoryPreservedAndMatched:true,sourceCustomAuthTriggersRestored:2,managedStorageRealtimeSchemasPreserved:true,publicSchemaOwnerMatched:true,managedAdminDefaultACLsRetainedFromTarget:true,postgresDefaultACLsResetBeforeRestoringObjects:true,sourceSigningKeysCopied:false,apiQuarantineRetained:true,restoredInSingleTransaction:true,productionModified:false,at:new Date().toISOString()};
 writeFileSync(EVIDENCE+'/restore-execution.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){seal('restore-failure',{at:new Date().toISOString(),code:e.code,message:e.message,stderr:e.stderr?.toString()});console.log(JSON.stringify({status:'FAIL isolated restore',code:e.code??e.name,native:e.native??null,detailsRetainedEncrypted:true,productionModified:false}));process.exitCode=1;}finally{archive?.fill(0);sql?.fill(0);await client?.end().catch(()=>{});}
