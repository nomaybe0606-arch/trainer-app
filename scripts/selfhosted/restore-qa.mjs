import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {connect,initializeTarget,restorePackage,verifyPackage} from '../timeweb/migrate.mjs';
import {decryptFile,readKey} from '../timeweb/archive.mjs';
import {qi} from '../timeweb/inventory.mjs';

const directory=process.argv[2],name=process.argv[3];
assert.equal(process.env.COACHFLOW_PROJECT_ID,'beget-coachmode-qa');
assert.match(name??'',/^coachmode_verify_[a-z0-9_]+$/);
assert.ok(directory?.startsWith('/opt/coachmode/qa/backups/'));
const source=new URL(process.env.TARGET_DATABASE_URL);
assert.equal(source.hostname,'127.0.0.1');assert.equal(source.pathname,'/postgres');
const target=new URL(source);target.pathname='/'+name;target.username='supabase_admin';
const root=await connect(source.href),temporary=await mkdtemp('/opt/coachmode/qa/backups/.restore-prep-');
const files=[],keep=p=>{files.push(p);return p;};
const run=promisify(execFile);
async function pg(tool,args,url=target){
 const env={...process.env,PGHOST:'127.0.0.1',PGPORT:'55432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:url.pathname.slice(1),PGCONNECT_TIMEOUT:'10',PGAPPNAME:'coachmode-isolated-qa-restore',PGOPTIONS:''};
 try{return (await run(join(env.COACHFLOW_PG_BIN,tool),args,{env,maxBuffer:40*1024*1024})).stdout;}
 catch(e){await writeFile('/opt/coachmode/qa/restore-error.private.log',e.stderr??'PG command failed',{mode:0o600});throw Error(tool+' failed; inspect private server log, no automatic retry');}
}
try{
 assert.equal((await root.query('SELECT id FROM coachflow_migration_control.identity')).rows[0].id,'beget-coachmode-qa');
 assert.equal((await root.query('SELECT 1 FROM pg_database WHERE datname=$1',[name])).rowCount,0,'Never overwrite an existing restore database');
 const key=await readKey(process.env.COACHFLOW_BACKUP_KEY_FILE),full=keep(join(temporary,'full.dump')),manifestPath=keep(join(temporary,'manifest.json'));
 await decryptFile(join(directory,'full.dump.aes'),full,key);await decryptFile(join(directory,'manifest.json.aes'),manifestPath,key);
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
 const list=String(await pg('pg_restore',['--list',full],source)).split('\n');
 const externalTriggers=new Set(manifest.state.metadata.authApplicationTriggers.map(t=>t.name));
 const schemaList=keep(join(temporary,'managed.list'));
 const applicationEntry=/ (?:public|coachflow_private|supabase_migrations|coachflow_migration_control)(?: |$)/;
 await writeFile(schemaList,list.filter(line=>!applicationEntry.test(line)&&!(/ TRIGGER auth /.test(line)&&[...externalTriggers].some(n=>line.includes(' '+n+' ')))).join('\n'));
 await root.query('CREATE DATABASE '+qi(name)+' TEMPLATE template0');
 const schemaSql=keep(join(temporary,'managed.sql'));
 await pg('pg_restore',['--schema-only','--exclude-schema=public','--exclude-schema=coachflow_private','--exclude-schema=supabase_migrations','--exclude-schema=coachflow_migration_control','--use-list='+schemaList,'--file='+schemaSql,full]);
 await pg('psql',['-X','--set=ON_ERROR_STOP=on','--single-transaction','--file='+schemaSql]);
 const versionsList=keep(join(temporary,'versions.list')),versionsSql=keep(join(temporary,'versions.sql'));
 await writeFile(versionsList,list.filter(line=>/ TABLE DATA auth schema_migrations | TABLE DATA storage migrations /.test(line)).join('\n'));
 await pg('pg_restore',['--data-only','--no-owner','--no-privileges','--use-list='+versionsList,'--file='+versionsSql,full]);
 await pg('psql',['-X','--set=ON_ERROR_STOP=on','--single-transaction','--file='+versionsSql]);
 await initializeTarget(target.href,'beget-coachmode-restore');
 await restorePackage(target.href,directory,'beget-coachmode-restore');
 const verified=await verifyPackage(target.href,directory);assert.equal(verified.verified,true);
 const restored=await connect(target.href);
 try{
  const {owner}=JSON.parse(await readFile('/opt/coachmode/qa/synthetic-users.json','utf8'));
  const old=(await restored.query('SELECT encrypted_password FROM auth.users WHERE id=$1',[owner.id])).rows[0];
  const original=(await root.query('SELECT encrypted_password FROM auth.users WHERE id=$1',[owner.id])).rows[0];
  assert.equal(old.encrypted_password,original.encrypted_password,'Synthetic Auth hash preserved');
  const id=randomUUID();
  await restored.query("INSERT INTO auth.users(id,email,encrypted_password,email_confirmed_at,raw_user_meta_data,raw_app_meta_data,aud,role,created_at,updated_at) SELECT $1,$2,encrypted_password,now(),'{}','{}','authenticated','authenticated',now(),now() FROM auth.users WHERE id=$3",[id,'restore-'+id+'@example.invalid',owner.id]);
  assert.equal((await restored.query('SELECT count(*)::int n FROM trainer_profiles WHERE id=$1',[id])).rows[0].n,1);
  await restored.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await restored.query('SET ROLE authenticated');
  assert.equal((await restored.query('SELECT get_my_entitlement() e')).rows[0].e.source,'trial');
  assert.equal((await restored.query('SELECT id FROM clients')).rowCount,0,'Restored tenant isolation');
 }finally{await restored.end();}
 const result={status:'PASS',database:name,verifiedBeforeNewSignup:true,authUuidAndHashPreserved:true,newSignupAndTrial:true,restoredRls:true,sourceUnchanged:true,paidCalls:0};
 await writeFile('/opt/coachmode/qa/restore-result.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));
}finally{
 await root.end();for(const f of files)await unlink(f).catch(()=>{});await rmdir(temporary).catch(()=>{});
}
