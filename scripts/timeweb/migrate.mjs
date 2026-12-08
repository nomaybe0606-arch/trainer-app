import pg from 'pg';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp,unlink,rmdir,copyFile} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,randomBytes} from 'node:crypto';
import {encryptFile,decryptFile,readKey,fileHash,sha256} from './archive.mjs';
import {inventory,assertM46,compareInventory,applicationSchemas,managedSchemas,ignoredManagedTables,needsExplicitPlatformTransfer,rowSummarySql,tableSql,qi,literal} from './inventory.mjs';

export function connection(url){
 if(!url)throw Error('Database connection environment variable is missing');
 const u=new URL(url);if(!['postgres:','postgresql:'].includes(u.protocol))throw Error('PostgreSQL URL required');
 const local=['localhost','127.0.0.1','[::1]'].includes(u.hostname),ca=process.env.PGSSLROOTCERT;
 return{u,local,ca};
}
export function cloudSourceRole(url,reference){
 const {u,local}=connection(url);
 if(!reference||local)return null;
 if(reference!=='hcmkxgdavtxeeekvucis'||!u.hostname.endsWith('.pooler.supabase.com')||decodeURIComponent(u.username)!=='cli_login_postgres.'+reference)throw Error('Cloud source identity mismatch');
 return 'postgres';
}
export async function connect(url){
 const{u,local,ca}=connection(url);
 const sourceRole=cloudSourceRole(url,process.env.COACHFLOW_CLOUD_SOURCE_REF);
 const client=new pg.Client({host:u.hostname,port:Number(u.port||5432),user:decodeURIComponent(u.username),password:decodeURIComponent(u.password),database:decodeURIComponent(u.pathname.slice(1)),connectionTimeoutMillis:10000,ssl:local?false:{rejectUnauthorized:true,...(ca?{ca:await readFile(ca,'utf8')}:{})},application_name:'coachflow-m46-migration'});
 try{
  await client.connect();
  // Session poolers can ignore startup options. Scope this opt-in to Cloud;
  // never turn a local import target read-only or change its effective role.
  if(sourceRole){await client.query('SET ROLE postgres');await client.query('SET default_transaction_read_only=on');}
  return client;
 }catch(e){await client.end().catch(()=>{});throw e;}
}
async function cli(name,args,{url,readonly=false,input}={}){
 const {u,local}=connection(url),exe=join(process.env.COACHFLOW_PG_BIN??'',name+(process.platform==='win32'?'.exe':''));
 if(readonly&&cloudSourceRole(url,process.env.COACHFLOW_CLOUD_SOURCE_REF))args=['--role=postgres',...args];
 const env={...process.env,PGHOST:u.hostname,PGPORT:u.port||'5432',PGUSER:decodeURIComponent(u.username),PGPASSWORD:decodeURIComponent(u.password),PGDATABASE:decodeURIComponent(u.pathname.slice(1)),PGSSLMODE:local?'disable':'verify-full',PGCONNECT_TIMEOUT:'10',PGAPPNAME:'coachflow-m46-transfer',PGOPTIONS:readonly?'-c default_transaction_read_only=on':''};
 return new Promise((accept,reject)=>{
  const child=spawn(exe,args,{env,windowsHide:true,stdio:['pipe','pipe','pipe']}),out=[],err=[];
  child.stdout.on('data',b=>out.push(b));child.stderr.on('data',b=>err.push(b));child.on('error',()=>reject(Error(name+' could not start; check COACHFLOW_PG_BIN')));
  child.on('close',code=>{if(code===0)accept(Buffer.concat(out));else{const error=Error(name+' failed; no automatic retry');error.details=Buffer.concat(err).toString();reject(error);}});
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
async function cleanup(files,dir){for(const file of files)await unlink(file).catch(()=>{});await rmdir(dir).catch(()=>{});}
export async function initializeTarget(url,targetId){
 if(!/^[a-z0-9][a-z0-9-]{2,62}$/.test(targetId??''))throw Error('Explicit target identity required');
 const db=await connect(url);
 try{
  await db.query('BEGIN');
  const tables=(await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN('public','coachflow_private','supabase_migrations') AND c.relkind IN('r','p')")).rows[0].n;
  if(tables!==0)throw Error('Target is not empty; refusing to initialize or touch an existing application');
  const users=(await db.query("SELECT CASE WHEN to_regclass('auth.users') IS NULL THEN false ELSE true END present")).rows[0].present;
  if(users&&(await db.query('SELECT count(*)::int n FROM auth.users')).rows[0].n!==0)throw Error('Target Auth is not empty');
  await db.query('CREATE SCHEMA coachflow_migration_control;REVOKE ALL ON SCHEMA coachflow_migration_control FROM PUBLIC');
  await db.query('CREATE TABLE coachflow_migration_control.identity(id text PRIMARY KEY);CREATE TABLE coachflow_migration_control.imports(id uuid PRIMARY KEY,manifest_sha256 text NOT NULL,completed_at timestamptz NOT NULL DEFAULT now())');
  await db.query('INSERT INTO coachflow_migration_control.identity VALUES($1)',[targetId]);await db.query('COMMIT');
  return{targetId,initialized:true};
 }catch(e){await db.query('ROLLBACK');throw e;}finally{await db.end();}
}
export async function exportPackage(url,directory,{keyFile=process.env.COACHFLOW_BACKUP_KEY_FILE,configDirectory,storageArchive}={}){
 const key=await readKey(keyFile);directory=resolve(directory);await mkdir(directory,{recursive:false,mode:0o700});
 const temp=await mkdtemp(join(directory,'.private-')),files=[],db=await connect(url);
 const keep=path=>{files.push(path);return path;};
 try{
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;SET LOCAL TIME ZONE 'UTC'");
  const state=await inventory(db);assertM46(state);
  const unknown=state.platformTables.filter(t=>!['extensions','vault','realtime','_realtime','_analytics','_supabase','net','cron','graphql','graphql_public','supabase_functions','pgsodium','pgsodium_masks'].includes(t.schema));
  if(unknown.length)throw Error('Unclassified schema data; review inventory before export: '+[...new Set(unknown.map(t=>t.schema))].join(','));
  if(state.platformTables.some(needsExplicitPlatformTransfer))throw Error('Nonempty platform secrets/jobs require an explicit key/configuration-preserving migration; no silent omission allowed');
  if(state.tables.some(t=>t.schema==='storage'&&t.name==='objects'&&Number(t.count)>0)&&!storageArchive)throw Error('Storage objects exist; a quiesced file archive is required');
  const snapshot=(await db.query('SELECT pg_export_snapshot() id')).rows[0].id;
  const common=['--format=custom','--no-owner','--snapshot='+snapshot];
  const archiveNames=[];
  async function dump(name,args){const raw=keep(join(temp,name));await cli('pg_dump',[...common,...args,'--file='+raw],{url,readonly:true});await encryptFile(raw,join(directory,name+'.aes'),key);archiveNames.push(name+'.aes');}
  // Full immutable source archive also retains managed schemas, extensions and their history.
  await dump('full.dump',[]);
  await dump('application.dump',applicationSchemas.filter(s=>s!=='coachmode_billing'||state.migrations.length>=47).map(s=>'--schema='+s));
  await dump('managed-data.dump',['--data-only',...managedSchemas.map(s=>'--schema='+s),...Array.from(ignoredManagedTables).map(t=>'--exclude-table-data='+t)]);
  const roles=keep(join(temp,'roles.sql'));await writeFile(roles,await cli('pg_dumpall',['--roles-only','--no-role-passwords'],{url,readonly:true}),{mode:0o600});await encryptFile(roles,join(directory,'roles.sql.aes'),key);archiveNames.push('roles.sql.aes');
  if(configDirectory){const config={};for(const file of ['.env','coachflow-api.env','certs/fullchain.pem','certs/privkey.pem'])config[file]=(await readFile(join(configDirectory,file))).toString('base64');const path=keep(join(temp,'configuration.json'));await writeFile(path,JSON.stringify(config),{mode:0o600});await encryptFile(path,join(directory,'configuration.json.aes'),key);archiveNames.push('configuration.json.aes');}
  if(storageArchive){const path=keep(join(temp,'storage.tar'));await copyFile(storageArchive,path);await encryptFile(path,join(directory,'storage.tar.aes'),key);archiveNames.push('storage.tar.aes');}
  const packageFiles={};for(const name of archiveNames)packageFiles[name]=await fileHash(join(directory,name));
  const manifest={format:'coachflow-transfer/v1',id:randomUUID(),at:new Date().toISOString(),state,files:packageFiles,managedSystemHistory:'preserved in full.dump; target Auth/Storage migration tables remain target-owned',platformState:'archived in full.dump; services are configured separately, never blindly overwritten'};
  const path=keep(join(temp,'manifest.json'));await writeFile(path,JSON.stringify(manifest),{mode:0o600});await encryptFile(path,join(directory,'manifest.json.aes'),key);
  await db.query('COMMIT');await writeFile(join(directory,'package.json'),JSON.stringify({format:manifest.format,id:manifest.id,manifestSha256:await fileHash(join(directory,'manifest.json.aes')),files:packageFiles},null,2),{flag:'wx',mode:0o600});
  return{directory,id:manifest.id,publicTables:state.tables.filter(t=>t.schema==='public').length,migrations:state.migrations.length,encrypted:true};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();await cleanup(files,temp);}
}
async function unpack(directory,key,temp,keep){
 const envelope=JSON.parse(await readFile(join(directory,'package.json'),'utf8'));
 if(await fileHash(join(directory,'manifest.json.aes'))!==envelope.manifestSha256)throw Error('Manifest file checksum mismatch');
 const path=keep(join(temp,'manifest.json'));await decryptFile(join(directory,'manifest.json.aes'),path,key);const manifest=JSON.parse(await readFile(path,'utf8'));assertM46(manifest.state);
 if(manifest.id!==envelope.id)throw Error('Package identity mismatch');
 for(const[name,hash]of Object.entries(manifest.files)){if(!/^[a-z-]+\.(?:dump|sql|tar|json)\.aes$/.test(name))throw Error('Unsafe archive entry');if(await fileHash(join(directory,name))!==hash)throw Error('Encrypted archive checksum mismatch: '+name);}
 return manifest;
}
async function checkManagedCompatibility(db,source){
 await db.query('SET search_path=public,pg_catalog');
 for(const t of source.tables.filter(t=>managedSchemas.includes(t.schema)&&!ignoredManagedTables.has(t.schema+'.'+t.name))){
  const actual=(await db.query(`SELECT a.attname name,format_type(a.atttypid,a.atttypmod) type,a.attnotnull required,pg_get_expr(d.adbin,d.adrelid) AS default FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=to_regclass($1) AND a.attnum>0 AND NOT a.attisdropped`,[tableSql(t)])).rows;
  if(!actual.length||t.columns.some(c=>!actual.some(a=>a.name===c.name&&a.type===c.type)))throw Error('Auth/Storage schema incompatible: '+t.schema+'.'+t.name);
  if(actual.some(c=>c.required&&!c.default&&!t.columns.some(s=>s.name===c.name)))throw Error('Target managed schema has unsupported required columns: '+t.name);
  if((await db.query(`SELECT count(*)::text n FROM ${tableSql(t)}`)).rows[0].n!=='0')throw Error('Managed target table is not empty: '+t.name);
 }
}
export async function restorePackage(url,directory,targetId,{keyFile=process.env.COACHFLOW_BACKUP_KEY_FILE}={}){
 const key=await readKey(keyFile);directory=resolve(directory);const temp=await mkdtemp(join(dirname(directory),'.restore-')),files=[],keep=p=>{files.push(p);return p;},db=await connect(url);
 try{
  const manifest=await unpack(directory,key,temp,keep),identity=(await db.query('SELECT id FROM coachflow_migration_control.identity')).rows;
  if(!Array.isArray(manifest.state.metadata.authApplicationTriggers))throw Error('Archive lacks application Auth triggers; create a fresh read-only export with current tools');
  if(identity.length!==1||identity[0].id!==targetId)throw Error('Target identity mismatch');
  if(!(await db.query('SHOW server_version')).rows[0].server_version.startsWith('17.'))throw Error('Target must use PostgreSQL 17');
  const extensions=(await db.query('SELECT e.extname name,e.extversion version,n.nspname schema FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace')).rows;
  if(manifest.state.extensions.some(e=>!extensions.some(t=>t.name===e.name&&t.version===e.version&&t.schema===e.schema)))throw Error('Source extension names, versions and schemas must match target; review manifest before restore');
  if((await db.query('SELECT count(*)::int n FROM coachflow_migration_control.imports')).rows[0].n)throw Error('Target has already imported a package; duplicate/legacy reimport is forbidden');
  const appTables=(await db.query("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY($1) AND c.relkind IN('r','p')",[applicationSchemas])).rows[0].n;
  if(appTables)throw Error('Application target is not empty');
  await checkManagedCompatibility(db,manifest.state);
  for(const name of ['application.dump','managed-data.dump'])await decryptFile(join(directory,name+'.aes'),keep(join(temp,name)),key);
  const list=String(await cli('pg_restore',['--list',join(temp,'application.dump')],{url}));
  const selected=list.split('\n').filter(line=>!/^\d+; \d+ \d+ SCHEMA - public /.test(line)&&!/^\d+; \d+ \d+ TRIGGER (public|coachflow_private) \S+ cf_transfer_freeze /.test(line)).join('\n');
  const listPath=keep(join(temp,'restore.list'));await writeFile(listPath,selected);
  const managed=await cli('pg_restore',['--no-owner','--no-privileges','--disable-triggers','--file=-',join(temp,'managed-data.dump')],{url});
  const app=await cli('pg_restore',['--no-owner','--use-list='+listPath,'--file=-',join(temp,'application.dump')],{url});
  // Windows pg_restore text stdout converts body newlines. Reapply exact source bytes
  // encoded as hex, so SQL/dollar-quoted function bodies survive on every platform.
  const definitions=manifest.state.metadata.functions.map(f=>`DO $source_function$ BEGIN EXECUTE convert_from(decode(${literal(Buffer.from(f.definition,'utf8').toString('hex'))},'hex'),'UTF8');END $source_function$;`).join('\n');
  // Target default privileges can add grants not mentioned in pg_dump's ACL delta.
  // Rebuild exact source ownership/ACL, including removal of any inherited extra grants.
  const permissions=[...manifest.state.metadata.schemaAcl.map(s=>({...s,kind:'SCHEMA',object:qi(s.schema),lookup:`SELECT nspacl acl,nspowner owner FROM pg_namespace WHERE nspname=${literal(s.schema)}`,defaultKind:'n'})),...manifest.state.metadata.tableAcl.map(t=>({...t,kind:'TABLE',object:t.table,lookup:`SELECT relacl acl,relowner owner FROM pg_class WHERE oid=${literal(t.table)}::regclass`,defaultKind:'r'})),...manifest.state.metadata.functions.map(f=>({...f,kind:'FUNCTION',object:f.signature,lookup:`SELECT proacl acl,proowner owner FROM pg_proc WHERE oid=${literal(f.signature)}::regprocedure`,defaultKind:'f'}))].map(o=>{
   const grants=o.grants?.length?'ARRAY['+o.grants.map(literal).join(',')+']::aclitem[]':"'{}'::aclitem[]";
   return `ALTER ${o.kind} ${o.object} OWNER TO ${qi(o.owner)};DO $permissions$ DECLARE cf_acl record;cf_current aclitem[];BEGIN
    SELECT coalesce(obj.acl,acldefault('${o.defaultKind}',obj.owner)) INTO cf_current FROM (${o.lookup}) obj;
    IF coalesce(array_length(cf_current,1),0)>0 THEN FOR cf_acl IN SELECT DISTINCT a.grantee FROM aclexplode(cf_current) a LOOP
     EXECUTE 'REVOKE ALL ON ${o.kind} ${o.object.replaceAll("'","''")} FROM '||CASE WHEN cf_acl.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(cf_acl.grantee)) END||' CASCADE';
    END LOOP;END IF;
    IF coalesce(array_length(${grants},1),0)>0 THEN FOR cf_acl IN SELECT * FROM aclexplode(${grants}) ORDER BY grantor,grantee,privilege_type LOOP
     EXECUTE 'GRANT '||cf_acl.privilege_type||' ON ${o.kind} ${o.object.replaceAll("'","''")} TO '||CASE WHEN cf_acl.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(cf_acl.grantee)) END||CASE WHEN cf_acl.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END;
    END LOOP;END IF;END $permissions$;`;
  }).join('\n');
  // REVOKE ALL ON TABLE also removes column grants. M37 intentionally grants only
  // selected client columns, so restore those exactly rather than widening SELECT.
  const columnPermissions=manifest.state.metadata.columnAcl.map(o=>{
   const grants=o.grants.length?'ARRAY['+o.grants.map(literal).join(',')+']::aclitem[]':"'{}'::aclitem[]";
   return `DO $column_permissions$ DECLARE cf_acl record;cf_current aclitem[];BEGIN
    SELECT attacl INTO cf_current FROM pg_attribute WHERE attrelid=${literal(o.table)}::regclass AND attname=${literal(o.column)};
    IF coalesce(array_length(cf_current,1),0)>0 THEN FOR cf_acl IN SELECT DISTINCT acl.grantee FROM aclexplode(cf_current) acl LOOP
     EXECUTE 'REVOKE ALL PRIVILEGES (${qi(o.column).replaceAll("'","''")}) ON TABLE ${o.table.replaceAll("'","''")} FROM '||CASE WHEN cf_acl.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(cf_acl.grantee)) END||' CASCADE';
    END LOOP;END IF;
    IF coalesce(array_length(${grants},1),0)>0 THEN FOR cf_acl IN SELECT * FROM aclexplode(${grants}) ORDER BY grantor,grantee,privilege_type LOOP
     EXECUTE 'GRANT '||cf_acl.privilege_type||' (${qi(o.column).replaceAll("'","''")}) ON TABLE ${o.table.replaceAll("'","''")} TO '||CASE WHEN cf_acl.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(cf_acl.grantee)) END||CASE WHEN cf_acl.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END;
    END LOOP;END IF;END $column_permissions$;`;
  }).join('\n');
  const checks=manifest.state.tables.filter(t=>!ignoredManagedTables.has(t.schema+'.'+t.name)).map(t=>`DO $verify$ DECLARE cf_check record;BEGIN SELECT * INTO cf_check FROM (${rowSummarySql(t)}) s; IF cf_check.count<>${literal(t.count)} OR cf_check.checksum<>${literal(t.checksum)} THEN RAISE EXCEPTION 'Transfer checksum mismatch for %',${literal(t.schema+'.'+t.name)};END IF;END $verify$;`).join('\n');
  const guard=`SELECT pg_advisory_xact_lock(hashtext('coachflow-transfer')); DO $guard$ BEGIN IF NOT EXISTS(SELECT 1 FROM coachflow_migration_control.identity WHERE id=${literal(targetId)}) OR EXISTS(SELECT 1 FROM coachflow_migration_control.imports) OR EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r') THEN RAISE EXCEPTION 'Empty guarded target required';END IF;END $guard$; SET LOCAL session_replication_role=replica;SET LOCAL TIME ZONE 'UTC';SET LOCAL datestyle='ISO, YMD';\n`;
  // pg_dump --schema=public does not include triggers attached to auth.users.
  // Restore ONLY application-owned triggers after copying Auth rows, so signup
  // works without issuing duplicate profile, Trial, referral or credit events.
  const authTriggers=manifest.state.metadata.authApplicationTriggers.map(t=>{
   const mode={O:'ENABLE',D:'DISABLE',R:'ENABLE REPLICA',A:'ENABLE ALWAYS'}[t.enabled];
   if(!mode||!/^auth\./.test(t.table))throw Error('Invalid application Auth trigger metadata');
   return `DROP TRIGGER IF EXISTS ${qi(t.name)} ON ${t.table};\n${t.definition};\nALTER TABLE ${t.table} ${mode} TRIGGER ${qi(t.name)};`;
  }).join('\n');
  const sqlPath=keep(join(temp,'restore.sql'));await writeFile(sqlPath,Buffer.concat([Buffer.from(guard),managed,app,Buffer.from('\nSET LOCAL search_path=public,pg_catalog;\n'+definitions+'\n'+permissions+'\n'+columnPermissions+'\n'+authTriggers+'\n'+checks+`\nINSERT INTO coachflow_migration_control.imports(id,manifest_sha256) VALUES(${literal(manifest.id)},${literal(sha256(JSON.stringify(manifest)))});`)]),{mode:0o600});
  await cli('psql',['-X','--single-transaction','--set=ON_ERROR_STOP=on','--file='+sqlPath],{url});
  const actual=await inventory(db,manifest.state),errors=compareInventory(manifest.state,actual);
  if(errors.length){const e=Error('Restore requires investigation; keep target closed: '+errors.join('; '));e.metadataDiff=Object.fromEntries(['functions','tableAcl'].map(kind=>[kind,manifest.state.metadata[kind].filter(a=>!actual.metadata[kind].some(b=>JSON.stringify(a)===JSON.stringify(b))).slice(0,2).map(a=>{const b=actual.metadata[kind].find(b=>(b.signature??b.table)===(a.signature??a.table));const i=a.definition&&b?.definition?[...a.definition].findIndex((c,i)=>b.definition[i]!==c):-1;return{item:a.signature??a.table,sourceGrants:a.grants,targetGrants:b?.grants,definitionEqual:a.definition===b?.definition,sourceAtDifference:i>=0?a.definition.slice(Math.max(0,i-20),i+65):undefined,targetAtDifference:i>=0?b.definition.slice(Math.max(0,i-20),i+65):undefined};})]));throw e;}
  return{id:manifest.id,verified:true,publicTables:actual.tables.filter(t=>t.schema==='public').length,migrations:actual.migrations.length,metadataSha256:actual.metadataSha256};
 }finally{await db.end();await cleanup(files,temp);}
}
export async function verifyPackage(url,directory,{keyFile=process.env.COACHFLOW_BACKUP_KEY_FILE}={}){
 const key=await readKey(keyFile),temp=await mkdtemp(join(dirname(resolve(directory)),'.verify-')),files=[],db=await connect(url);
 try{const m=await unpack(resolve(directory),key,temp,p=>{files.push(p);return p;}),state=await inventory(db,m.state);const errors=compareInventory(m.state,state);return{verified:!errors.length,errors};}finally{await db.end();await cleanup(files,temp);}
}
export async function recoverFiles(directory,target,{keyFile=process.env.COACHFLOW_BACKUP_KEY_FILE}={}){
 const key=await readKey(keyFile);directory=resolve(directory);target=resolve(target);await mkdir(target,{recursive:false,mode:0o700});
 const temp=await mkdtemp(join(target,'.private-')),files=[],keep=p=>{files.push(p);return p;};
 try{
  const manifest=await unpack(directory,key,temp,keep);
  if(manifest.files['configuration.json.aes']){const config=keep(join(temp,'config.json'));await decryptFile(join(directory,'configuration.json.aes'),config,key);const values=JSON.parse(await readFile(config,'utf8'));for(const[name,value]of Object.entries(values)){if(!['.env','coachflow-api.env','certs/fullchain.pem','certs/privkey.pem'].includes(name))throw Error('Unsafe recovery config path');await mkdir(dirname(join(target,name)),{recursive:true,mode:0o700});await writeFile(join(target,name),Buffer.from(value,'base64'),{flag:'wx',mode:0o600});}}
  if(manifest.files['storage.tar.aes'])await decryptFile(join(directory,'storage.tar.aes'),join(target,'storage.tar'),key);
  return{recoveredIntoInactiveDirectory:target,appliedToRunningServices:false};
 }finally{await cleanup(files,temp);}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const[command,path,id]=process.argv.slice(2);
 try{
  let result;
  if(command==='key'){await writeFile(path,randomBytes(32),{flag:'wx',mode:0o600});result={created:true,keyPrinted:false};}
  else if(command==='init-target')result=await initializeTarget(process.env.TARGET_DATABASE_URL,id??path);
  else if(command==='export')result=await exportPackage(process.env.SOURCE_DATABASE_URL,path,{configDirectory:process.env.COACHFLOW_CONFIG_DIRECTORY,storageArchive:process.env.COACHFLOW_STORAGE_ARCHIVE});
  else if(command==='restore')result=await restorePackage(process.env.TARGET_DATABASE_URL,path,id);
  else if(command==='verify')result=await verifyPackage(process.env.TARGET_DATABASE_URL,path);
  else if(command==='recover-files')result=await recoverFiles(path,id);
  else throw Error('Use key PATH | init-target ID | export NEW_DIRECTORY | restore DIRECTORY TARGET_ID | verify DIRECTORY');
  console.log(JSON.stringify(result,null,2));if(result.verified===false)process.exitCode=1;
 }catch(e){console.error(e.message);process.exitCode=1;}
}
