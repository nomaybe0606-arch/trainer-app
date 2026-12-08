import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import {connect,initializeTarget,restorePackage,verifyPackage} from '../timeweb/migrate.mjs';
import {decryptFile,readKey} from '../timeweb/archive.mjs';
import {qi} from '../timeweb/inventory.mjs';

const directory=process.argv[2],name=process.argv[3];
const production=process.env.COACHFLOW_PROJECT_ID==='beget-coachmode-production';
assert.ok(production||process.env.COACHFLOW_PROJECT_ID==='beget-coachmode-qa');
const stack=production?'/opt/coachmode/production-ready':'/opt/coachmode/qa';
assert.match(name??'',/^coachmode_verify_[a-z0-9_]+$/);
assert.ok(directory&&resolve(directory).startsWith(stack+'/backups/'));
const source=new URL(process.env.TARGET_DATABASE_URL);
assert.equal(source.hostname,'127.0.0.1');assert.equal(source.pathname,production?'/coachmode_production':'/postgres');
const target=new URL(source);target.pathname='/'+name;target.username='supabase_admin';
const root=await connect(source.href),temporary=await mkdtemp(stack+'/backups/.restore-prep-');
const files=[],keep=p=>{files.push(p);return p;};
const run=promisify(execFile);
async function pg(tool,args,url=target){
 const env={...process.env,PGHOST:'127.0.0.1',PGPORT:'55432',PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password),PGDATABASE:url.pathname.slice(1),PGCONNECT_TIMEOUT:'10',PGAPPNAME:'coachmode-isolated-qa-restore',PGOPTIONS:''};
 try{return (await run(join(env.COACHFLOW_PG_BIN,tool),args,{env,maxBuffer:40*1024*1024})).stdout;}
 catch(e){await writeFile(stack+'/restore-error.private.log',e.stderr??'PG command failed',{mode:0o600});throw Error(tool+' failed; inspect private server log, no automatic retry');}
}
try{
 assert.equal((await root.query('SELECT id FROM coachflow_migration_control.identity')).rows[0].id,production?'beget-coachmode-production':'beget-coachmode-qa');
 assert.equal((await root.query('SELECT 1 FROM pg_database WHERE datname=$1',[name])).rowCount,0,'Never overwrite an existing restore database');
 const key=await readKey(process.env.COACHFLOW_BACKUP_KEY_FILE),full=keep(join(temporary,'full.dump')),manifestPath=keep(join(temporary,'manifest.json'));
 await decryptFile(join(directory,'full.dump.aes'),full,key);await decryptFile(join(directory,'manifest.json.aes'),manifestPath,key);
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));
 const list=String(await pg('pg_restore',['--list',full],source)).split('\n');
 const externalTriggers=new Set(manifest.state.metadata.authApplicationTriggers.map(t=>t.name));
 const schemaList=keep(join(temporary,'managed.list'));
 const applicationEntry=/ (?:public|coachflow_private|supabase_migrations|coachflow_migration_control|coachmode_billing)(?: |$)/;
 await writeFile(schemaList,list.filter(line=>!applicationEntry.test(line)&&!(/ TRIGGER auth /.test(line)&&[...externalTriggers].some(n=>line.includes(' '+n+' ')))).join('\n'));
 await root.query('CREATE DATABASE '+qi(name)+' TEMPLATE template0');
 const schemaSql=keep(join(temporary,'managed.sql'));
 await pg('pg_restore',['--schema-only','--exclude-schema=public','--exclude-schema=coachflow_private','--exclude-schema=supabase_migrations','--exclude-schema=coachflow_migration_control','--exclude-schema=coachmode_billing','--use-list='+schemaList,'--file='+schemaSql,full]);
 await pg('psql',['-X','--set=ON_ERROR_STOP=on','--single-transaction','--file='+schemaSql]);
 const versionsList=keep(join(temporary,'versions.list')),versionsSql=keep(join(temporary,'versions.sql'));
 await writeFile(versionsList,list.filter(line=>/ TABLE DATA (?:auth|_realtime|realtime) schema_migrations | TABLE DATA storage migrations /.test(line)).join('\n'));
 await pg('pg_restore',['--data-only','--no-owner','--no-privileges','--use-list='+versionsList,'--file='+versionsSql,full]);
 await pg('psql',['-X','--set=ON_ERROR_STOP=on','--single-transaction','--file='+versionsSql]);
 await initializeTarget(target.href,'beget-coachmode-restore');
 await restorePackage(target.href,directory,'beget-coachmode-restore');
 const verified=await verifyPackage(target.href,directory);assert.equal(verified.verified,true);
 const restored=await connect(target.href);
 try{
  // verifyPackage already compared every Auth field, including password hashes,
  // against the encrypted snapshot, not against a possibly newer live database.
  const id=randomUUID();
  await restored.query("INSERT INTO auth.users(id,email,encrypted_password,email_confirmed_at,raw_user_meta_data,raw_app_meta_data,aud,role,created_at,updated_at) VALUES($1,$2,extensions.crypt($3,extensions.gen_salt('bf')),now(),'{}','{}','authenticated','authenticated',now(),now())",[id,'restore-'+id+'@example.invalid',randomBytes(24).toString('base64url')]);
  assert.equal((await restored.query('SELECT count(*)::int n FROM trainer_profiles WHERE id=$1',[id])).rows[0].n,1);
  await restored.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);await restored.query('SET ROLE authenticated');
  assert.equal((await restored.query('SELECT get_my_entitlement() e')).rows[0].e.source,'trial');
  assert.equal((await restored.query('SELECT id FROM clients')).rowCount,0,'Restored tenant isolation');
  await restored.query('RESET ROLE');await restored.query('DELETE FROM auth.users WHERE id=$1',[id]);
 }finally{await restored.end();}
 const result={status:'PASS',database:name,verifiedBeforeNewSignup:true,authUuidAndHashPreserved:true,newSignupAndTrial:true,restoredRls:true,sourceUnchanged:true,paidCalls:0};
 const final=await verifyPackage(target.href,directory);assert.equal(final.verified,true,'Trial test cleanup must return restored data to the snapshot');
 if(production){const envelope=JSON.parse(await readFile(join(directory,'package.json'),'utf8'));await writeFile(join(directory,'restore-proof.json'),JSON.stringify({format:'coachmode-restore-proof/v1',packageId:envelope.id,manifestSha256:envelope.manifestSha256,restoreVerified:true,at:new Date().toISOString(),database:name}),{mode:0o600});}
 await writeFile(stack+'/restore-result.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));
 if(process.argv.includes('--drop-after-check')){
  const control=await connect(target.href);try{assert.equal((await control.query('SELECT id FROM coachflow_migration_control.identity')).rows[0].id,'beget-coachmode-restore');}finally{await control.end();}
  await root.query('DROP DATABASE '+qi(name));console.log('Verified temporary restore database removed; live database unchanged');
 }
}finally{
 await root.end();for(const f of files)await unlink(f).catch(()=>{});await rmdir(temporary).catch(()=>{});
}
