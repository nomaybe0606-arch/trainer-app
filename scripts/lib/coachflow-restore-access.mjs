import {execFileSync,spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import pg from '../../output/pro-trial-runtime/node_modules/pg/lib/index.js';
export const SOURCE='hcmkxgdavtxeeekvucis',TARGET='njoazsdgeehxvaieyodw';
export const PRIVATE='output/release-operations-20261020/private';
export const EVIDENCE='supabase/attestation/evidence/backup_restore_20261020';
export const PWSH='C:/Users/Владик/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe';
export async function native(exe,args,{env,input,maxBytes=128*1024*1024,timeout=180000}={}){
 return await new Promise((resolve,reject)=>{
  const child=spawn(exe,args,{env,windowsHide:true,stdio:['pipe','pipe','pipe']}),out=[],errors=[];let size=0,spawnError;
  const timer=setTimeout(()=>{child.kill();spawnError=Error('Native client timeout');},timeout);
  child.on('error',e=>{spawnError=e;});child.stdin.on('error',()=>{});
  child.stdout.on('data',b=>{size+=b.length;if(size>maxBytes){spawnError=Error('Native output bound exceeded');child.kill();}else out.push(b);});
  child.stderr.on('data',b=>errors.push(b));
  child.on('close',code=>{clearTimeout(timer);if(spawnError||code!==0){const e=spawnError??Error('Native client failed');e.code??=code;e.stderr=Buffer.concat(errors);e.native=exe.split('/').pop();reject(e);}else resolve(Buffer.concat(out));});
  child.stdin.end(input);
 });
}
export function decrypt(name){
 if(!/^[a-z0-9-]+$/.test(name))throw Error('Unsafe private record name');
 const command="$b=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes((Join-Path (Get-Location) '"+PRIVATE+'/'+name+".dpapi')),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);[Console]::Write([Text.Encoding]::UTF8.GetString($b))";
 return JSON.parse(execFileSync(PWSH,['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}).trim().replace(/^\uFEFF/,''));
}
export function seal(name,value){
 if(!/^[a-z0-9-]+$/.test(name))throw Error('Unsafe private record name');
 const command="$s=[Console]::In.ReadToEnd();$b=[Text.Encoding]::UTF8.GetBytes($s);[IO.File]::WriteAllBytes((Join-Path (Get-Location) '"+PRIVATE+'/'+name+".dpapi'),[Security.Cryptography.ProtectedData]::Protect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))";
 execFileSync(PWSH,['-NoProfile','-NonInteractive','-Command',command],{input:JSON.stringify(value),windowsHide:true,stdio:['pipe','pipe','pipe']});
}
export async function connectionOptions(kind){
 if(!['source','target'].includes(kind))throw Error('Unsupported connection kind');
 const ref=kind==='source'?SOURCE:TARGET,j=decrypt(kind==='source'?'production-backup-login':'test-restore-login');
 if(j.projectRef!==ref||j.login.role!=='cli_login_postgres'||j.sourceSqlReadOnly!==(kind==='source'))throw Error('Exact source/target credential gate failed');
 if(Date.now()-Date.parse(j.createdAt)>240000)throw Error('Temporary login needs refresh before connecting');
 const pooler=j.pooler.find(p=>typeof p.db_host==='string'&&p.db_host.endsWith('.pooler.supabase.com'));
 if(!pooler)throw Error('Missing official pooler');
 const dns=await(await fetch('https://dns.google/resolve?name='+encodeURIComponent(pooler.db_host)+'&type=A',{signal:AbortSignal.timeout(10000)})).json();
 const ip=dns.Answer?.find(a=>a.type===1)?.data;if(!ip)throw Error('Public DNS answer missing');
 const ca='output/release-operations-20261020/supabase-root-ca.pem';
 const config={host:ip,port:5432,user:j.login.role+'.'+ref,password:j.login.password,database:'postgres',ssl:{rejectUnauthorized:true,servername:pooler.db_host,ca:readFileSync(ca,'utf8')},connectionTimeoutMillis:15000,application_name:'coachflow-'+kind+'-backup-restore'};
 const env={...process.env,PGHOST:pooler.db_host,PGHOSTADDR:ip,PGPORT:'5432',PGUSER:config.user,PGPASSWORD:j.login.password,PGDATABASE:'postgres',PGSSLMODE:'verify-full',PGSSLROOTCERT:ca,PGCONNECT_TIMEOUT:'15',PGAPPNAME:config.application_name};
 if(kind==='source')env.PGOPTIONS='-c default_transaction_read_only=on -c lock_timeout=5000 -c statement_timeout=120000';
 return {ref,config,env};
}
export async function connect(kind){
 const options=await connectionOptions(kind),client=new pg.Client(options.config);
 await client.connect();client.on('notice',()=>{});
 try{if(kind==='source')await client.query('SET default_transaction_read_only=on');await client.query('SET ROLE postgres');
 const {rows:[identity]}=await client.query("SELECT current_user,current_setting('default_transaction_read_only') AS default_readonly,current_setting('server_version') AS version,has_schema_privilege(current_user,'auth','USAGE') AS auth_usage,CASE WHEN to_regnamespace('supabase_migrations') IS NULL THEN false ELSE has_schema_privilege(current_user,'supabase_migrations','USAGE') END AS ledger_usage");
 if(identity.current_user!=='postgres'||(kind==='source'&&identity.default_readonly!=='on'))throw Error('Effective role/read-only gate failed');
 return {client,options,identity};}catch(e){await client.end().catch(()=>{});throw e;}
}
