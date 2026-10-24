import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {connect,seal,PRIVATE,EVIDENCE,SOURCE,TARGET} from './lib/coachflow-restore-access.mjs';
const native='output/release-operations-20261020/pg17/bin/';
const hash=x=>createHash('sha256').update(x).digest('hex');
const qi=x=>'"'+x.replaceAll('"','""')+'"';
let client,archive;
async function runNative(exe,args,{env,input,maxBytes=128*1024*1024,timeout=180000}={}){
 return await new Promise((resolve,reject)=>{
  const child=spawn(exe,args,{env,windowsHide:true,stdio:['pipe','pipe','pipe']}),out=[],errors=[];let size=0,spawnError;
  const timer=setTimeout(()=>{child.kill();spawnError=Error('Native client timeout');},timeout);
  child.on('error',e=>{spawnError=e;});
  // pg_restore --list intentionally stops reading after the TOC. A closed stdin pipe is
  // harmless only when the process itself exits successfully; never discard nonzero exits.
  child.stdin.on('error',()=>{});
  child.stdout.on('data',b=>{size+=b.length;if(size>maxBytes){spawnError=Error('Native output bound exceeded');child.kill();}else out.push(b);});
  child.stderr.on('data',b=>errors.push(b));
  child.on('close',code=>{clearTimeout(timer);if(spawnError||code!==0){const e=spawnError??Error('Native client failed');e.code??=code;e.stderr=Buffer.concat(errors);e.native=exe.split('/').pop();reject(e);}else resolve(Buffer.concat(out));});
  child.stdin.end(input);
 });
}
try{
 if(existsSync(PRIVATE+'/production-backup.aesgcm'))throw Error('Refusing to replace an existing protected backup');
 const access=await connect('source');client=access.client;
 await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const {rows:[snapshot]}=await client.query("SELECT pg_export_snapshot() AS id,transaction_timestamp() AS at,current_setting('transaction_read_only') AS readonly");
 if(snapshot.readonly!=='on')throw Error('Read-only snapshot gate failed');
 const {rows:tables}=await client.query("SELECT n.nspname AS schema,c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname NOT LIKE 'pg_%' AND n.nspname NOT IN ('information_schema','extensions') ORDER BY n.nspname,c.relname");
 const digest=[];
 for(const t of tables){
  const {rows:[r]}=await client.query(`SELECT count(*)::int AS count,md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) AS digest FROM ${qi(t.schema)}.${qi(t.name)} t`);
  digest.push({...t,...r});
 }
 const {rows:roles}=await client.query("SELECT rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls FROM pg_roles ORDER BY rolname");
 const {rows:memberships}=await client.query("SELECT a.rolname AS role,b.rolname AS member,m.admin_option,m.inherit_option,m.set_option FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.roleid JOIN pg_roles b ON b.oid=m.member ORDER BY 1,2");
 const {rows:ledger}=await client.query('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version');
 if(ledger.length!==35)throw Error('Expected exact M35 source ledger');
 archive=await runNative(native+'pg_dump.exe',['--format=custom','--no-owner','--no-comments','--no-publications','--no-subscriptions','--role=postgres','--snapshot='+snapshot.id,'--dbname=postgres'],{env:access.options.env});
 if(archive.subarray(0,5).toString()!=='PGDMP')throw Error('Invalid custom archive header');
 const toc=(await runNative(native+'pg_restore.exe',['--list'],{input:archive,maxBytes:16*1024*1024})).toString();
 for(const required of ['TABLE DATA auth users','TABLE DATA auth identities','TABLE DATA public clients','TABLE DATA public workouts','TABLE DATA supabase_migrations schema_migrations'])if(!toc.includes(required))throw Error('Archive is incomplete: '+required);
 const publicSchema=await runNative(native+'pg_dump.exe',['--schema-only','--schema=public','--no-owner','--no-comments','--no-publications','--no-subscriptions','--role=postgres','--snapshot='+snapshot.id,'--dbname=postgres'],{env:access.options.env,maxBytes:16*1024*1024,timeout:60000});
 const key=randomBytes(32),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 const encrypted=Buffer.concat([cipher.update(archive),cipher.final()]),tag=cipher.getAuthTag();
 seal('backup-key',{key:key.toString('base64'),iv:iv.toString('base64'),tag:tag.toString('base64'),algorithm:'aes-256-gcm'});
 writeFileSync(PRIVATE+'/production-backup.aesgcm',encrypted);
 const manifest={sourceRef:SOURCE,targetRef:TARGET,createdAt:new Date().toISOString(),snapshotAt:snapshot.at,sourceReadOnly:true,archiveBytes:archive.length,archiveSha256:hash(archive),encryptedSha256:hash(encrypted),tables:digest,roles,memberships,ledger:ledger.map(x=>x.version),archiveToc:toc,publicSchema:publicSchema.toString('utf8'),platformKeysOrRolePasswordsCopied:false};
 seal('backup-manifest',manifest);
 const verify=createDecipheriv('aes-256-gcm',key,iv);verify.setAuthTag(tag);const decoded=Buffer.concat([verify.update(readFileSync(PRIVATE+'/production-backup.aesgcm')),verify.final()]);
 if(hash(decoded)!==manifest.archiveSha256)throw Error('Encrypted backup roundtrip failed');
 decoded.fill(0);key.fill(0);archive.fill(0);
 await client.query('ROLLBACK');
 const safe={status:'PASS encrypted consistent logical backup created; restore NOT RUN',sourceRef:SOURCE,createdAt:manifest.createdAt,snapshotAt:snapshot.at,readOnlyTransactionVerified:true,tlsVerified:true,archiveBytes:manifest.archiveBytes,archiveSha256:manifest.archiveSha256,encryptedSha256:manifest.encryptedSha256,tableCount:digest.length,authUsers:digest.find(t=>t.schema==='auth'&&t.name==='users')?.count,migrations:ledger.length,archiveTocRequiredEntriesVerified:true,encryptionRoundtripVerified:true,plaintextWrittenToDisk:false,sourceSigningKeysOrRolePasswordsCopied:false};
 writeFileSync(EVIDENCE+'/protected-backup.json',JSON.stringify(safe,null,2));console.log(JSON.stringify(safe));
}catch(e){if(e.stderr)seal('backup-failure',{at:new Date().toISOString(),stderr:Buffer.from(e.stderr).toString()});console.log(JSON.stringify({status:'FAIL protected backup',code:e.code??e.status??e.name,message:e.stderr?'Native dump error retained encrypted; details suppressed':String(e.message).slice(0,180),stderrStoredEncrypted:Boolean(e.stderr),targetModified:false}));process.exitCode=1;}finally{archive?.fill(0);await client?.end().catch(()=>{});}
