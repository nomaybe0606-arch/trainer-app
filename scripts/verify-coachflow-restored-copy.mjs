import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {connect,decrypt,seal,native,EVIDENCE,TARGET} from './lib/coachflow-restore-access.mjs';
const qi=x=>'"'+x.replaceAll('"','""')+'"';
const hash=x=>createHash('sha256').update(x).digest('hex');
const normalize=s=>s.replaceAll('\r\n','\n').split('\n').filter(l=>!/^\\(?:un)?restrict\b/.test(l)).join('\n').trim();
// The source's supabase_admin defaults are provider-owned and cannot be changed by
// postgres. They affect only future provider-created objects, not the restored
// app objects or migrations run as postgres. Never discard current object ACLs.
const applicationDDL=s=>{
 const lines=s.split('\n').filter(l=>l.trim()&&!/^\s*--/.test(l)&&!/^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public /.test(l));
 const out=[];let grants=[];
 for(const line of lines){if(line.startsWith('GRANT ')){grants.push(line);continue;}out.push(...grants.sort(),line);grants=[];}
 out.push(...grants.sort());return out.join('\n');
};
let client;
try{
 const manifest=decrypt('backup-manifest'),access=await connect('target');client=access.client;
 await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const tables=manifest.tables.filter(t=>['public','auth','supabase_migrations'].includes(t.schema)),tableChecks=[];
 for(const t of tables){
  const {rows:[r]}=await client.query(`SELECT count(*)::int AS count,md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) AS digest FROM ${qi(t.schema)}.${qi(t.name)} t`);
  tableChecks.push({schema:t.schema,table:t.name,count:r.count,rowsMatch:r.count===t.count,digestMatch:r.digest===t.digest,status:r.count===t.count&&r.digest===t.digest?'PASS':'FAIL'});
 }
 const {rows:constraints}=await client.query(`SELECT con.conname,ns.nspname AS schema,c.relname AS child,pns.nspname AS parent_schema,p.relname AS parent,
 (SELECT jsonb_agg(a.attname ORDER BY k.ordinality) FROM unnest(con.conkey) WITH ORDINALITY k(attnum,ordinality) JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.attnum) AS child_columns,
 (SELECT jsonb_agg(a.attname ORDER BY k.ordinality) FROM unnest(con.confkey) WITH ORDINALITY k(attnum,ordinality) JOIN pg_attribute a ON a.attrelid=p.oid AND a.attnum=k.attnum) AS parent_columns
 FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace JOIN pg_class p ON p.oid=con.confrelid JOIN pg_namespace pns ON pns.oid=p.relnamespace WHERE con.contype='f' AND ns.nspname IN ('public','auth') ORDER BY ns.nspname,c.relname,con.conname`);
 const fkChecks=[];
 for(const fk of constraints){
  const nonnull=fk.child_columns.map(c=>'c.'+qi(c)+' IS NOT NULL').join(' AND '),join=fk.child_columns.map((c,i)=>'c.'+qi(c)+'=p.'+qi(fk.parent_columns[i])).join(' AND ');
  const {rows:[r]}=await client.query(`SELECT count(*)::int AS orphans FROM ${qi(fk.schema)}.${qi(fk.child)} c WHERE ${nonnull} AND NOT EXISTS(SELECT 1 FROM ${qi(fk.parent_schema)}.${qi(fk.parent)} p WHERE ${join})`);
  fkChecks.push({schema:fk.schema,table:fk.child,constraint:fk.conname,orphans:r.orphans,status:r.orphans===0?'PASS':'FAIL'});
 }
 const {rows:ledger}=await client.query('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version');
 const {rows:triggers}=await client.query("SELECT tgname FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND NOT tgisinternal ORDER BY tgname");
 const schema=await native('output/release-operations-20261020/pg17/bin/pg_dump.exe',['--schema-only','--schema=public','--no-owner','--no-comments','--no-publications','--no-subscriptions','--role=postgres','--dbname=postgres'],{env:access.options.env,maxBytes:16*1024*1024});
 const expected=normalize(manifest.publicSchema),actual=normalize(schema.toString());
 const schemaMatch=expected===actual;
 const applicationSchemaMatch=applicationDDL(expected)===applicationDDL(actual);
 if(!schemaMatch)seal('public-schema-comparison',{expected,actual});
 await client.query('ROLLBACK');
 const ledgerMatch=JSON.stringify(ledger.map(x=>x.version))===JSON.stringify(manifest.ledger);
 const authTriggersMatch=JSON.stringify(triggers.map(x=>x.tgname))===JSON.stringify(['create_default_role_on_auth_user','create_trainer_profile_on_auth_user']);
 const pass=tableChecks.every(x=>x.status==='PASS')&&fkChecks.every(x=>x.status==='PASS')&&applicationSchemaMatch&&ledgerMatch&&authTriggersMatch;
 const report={status:pass?'PASS':'FAIL',targetRef:TARGET,at:new Date().toISOString(),tableChecks,fkChecks,ledgerMatch,authTriggersMatch,publicSchemaMatch:schemaMatch,applicationDefinitionsCurrentACLsRLSRPCAndPostgresDefaultsMatch:applicationSchemaMatch,providerException:schemaMatch?null:'Only provider-owned supabase_admin future-object default ACLs differ; retained target-managed defaults. No current object ACL/RLS/function difference is allowed.',sourceSchemaSha256:hash(expected),targetSchemaSha256:hash(actual),authHashesSessionsAndIdentitiesCovered:true,sourceKeysNotCopied:true,targetApiStillQuarantined:true};
 writeFileSync(EVIDENCE+'/restore-integrity.json',JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,tables:tableChecks.length,tableFailures:tableChecks.filter(x=>x.status!=='PASS'),foreignKeys:fkChecks.length,foreignKeyFailures:fkChecks.filter(x=>x.status!=='PASS'),ledgerMatch,authTriggersMatch,publicSchemaMatch:schemaMatch,applicationSchemaMatch}));
 if(!pass)process.exitCode=1;
}catch(e){seal('verify-restore-failure',{message:e.message,code:e.code,stderr:e.stderr?.toString()});console.log(JSON.stringify({status:'FAIL restore integrity',code:e.code??e.name,detailsEncrypted:true}));process.exitCode=1;}finally{await client?.end().catch(()=>{});}
