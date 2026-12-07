import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {request} from 'node:https';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHmac,randomUUID} from 'node:crypto';
import {parseEnv} from 'node:util';
import {connect} from '../timeweb/migrate.mjs';
import {rowSummarySql} from '../timeweb/inventory.mjs';
import {decryptFile,readKey} from '../timeweb/archive.mjs';

const root='/opt/coachmode/production-ready';
assert.equal(process.env.COACHFLOW_PROJECT_ID,'beget-coachmode-production');
assert.equal(new URL(process.env.TARGET_DATABASE_URL).hostname,'127.0.0.1');
assert.equal(new URL(process.env.TARGET_DATABASE_URL).pathname,'/coachmode_production');
const env=parseEnv(await readFile(root+'/.env','utf8')),db=await connect(process.env.TARGET_DATABASE_URL),run=promisify(execFile),checks=[];
const check=(condition,label)=>{assert.ok(condition,label);checks.push(label);};
function token(id){const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url'),now=Math.floor(Date.now()/1000),body=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:id,role:'authenticated',aud:'authenticated',iat:now,exp:now+300,iss:'https://db.coachmode.ru/auth/v1'});return body+'.'+createHmac('sha256',env.JWT_SECRET).update(body).digest('base64url');}
function https(host,path,{jwt,origin='https://coachmode.ru',method='GET',body,publicPort=false,spoof=false}={}){
 return new Promise((ok,no)=>{const req=request({hostname:publicPort?host:'127.0.0.1',port:publicPort?443:55443,servername:host,path,method,headers:{Host:host,Origin:origin,apikey:env.ANON_KEY,...(jwt?{Authorization:'Bearer '+jwt}:{}),...(body?{'Content-Type':'application/json'}:{}),...(spoof?{'X-Forwarded-For':'46.147.112.164'}:{})}},res=>{const parts=[];res.on('data',x=>parts.push(x));res.on('end',()=>{const text=Buffer.concat(parts).toString();let data;try{data=JSON.parse(text);}catch{data=null;}ok({status:res.statusCode,data});});});req.on('error',no);req.setTimeout(15000,()=>req.destroy(Error('HTTPS timeout')));req.end(body?JSON.stringify(body):undefined);});
}
try{
 await db.query("SET TIME ZONE 'UTC';SET datestyle='ISO, YMD';SET search_path=public,pg_catalog");
 check((await db.query('SELECT id FROM coachflow_migration_control.identity')).rows[0].id==='beget-coachmode-production','Production database identity');
 check((await https('coachmode.ru','/healthz')).status===200,'Frontend HTTPS health with normal CA verification');
 check((await https('coachmode.ru','/readyz')).status===200,'Backend readiness confirms Auth/REST');
 const settings=await https('db.coachmode.ru','/auth/v1/settings');check(settings.status===200&&settings.data.disable_signup===true&&!settings.data.mailer_autoconfirm,'Registration closed and confirmation required');
 const denied=await https('db.coachmode.ru','/auth/v1/signup',{method:'POST',body:{email:'closed-'+randomUUID()+'@example.invalid',password:randomUUID()}});check(denied.status===422&&denied.data.error_code==='signup_disabled','Actual registration attempt rejected');
 const owner='2e4e401d-e804-438e-ad89-40d616e3dda4',ownerToken=token(owner);
 check((await https('db.coachmode.ru','/auth/v1/user',{jwt:ownerToken})).data?.id===owner,'Existing owner UUID accepted by Auth');
 const status=await https('coachmode.ru','/api/coachflow-ai?path=status',{jwt:ownerToken});check(status.status===200&&status.data.enabled===true&&status.data.paidEnabled===false,'Owner AI available; paid execution disabled');
 check((await https('coachmode.ru','/api/coachflow-ai?path=status')).status===401,'Anonymous AI request rejected');
 check((await https('coachmode.ru','/api/coachflow-ai?path=status',{jwt:ownerToken,origin:'https://foreign.invalid'})).status===403,'Foreign AI Origin rejected');
 const other=(await db.query('SELECT id FROM auth.users WHERE id<>$1 ORDER BY id LIMIT 1',[owner])).rows[0];assert.ok(other);
 const ordinary=await https('coachmode.ru','/api/coachflow-ai?path=status',{jwt:token(other.id)});check(ordinary.status===404||(ordinary.status===200&&ordinary.data.enabled===false),'Another existing trainer cannot access owner beta');
 const foreign=await https('db.coachmode.ru','/rest/v1/clients?trainer_id=eq.'+owner+'&select=id',{jwt:token(other.id)});check(foreign.status===200&&foreign.data.length===0,'Actual existing trainers remain isolated by RLS');
 for(const [host,path] of [['coachmode.ru','/app'],['db.coachmode.ru','/auth/v1/settings']])for(const spoof of [false,true])check((await https(host,path,{publicPort:true,spoof})).status===200,'Public HTTPS available without IP whitelist: '+host+'/'+spoof);
 const temporary=await mkdtemp(root+'/operations/.finance-check-'),manifestFile=temporary+'/manifest.json';let financial=[];
 try{
  await decryptFile(root+'/backups/precutover-cloud-20261207/manifest.json.aes',manifestFile,await readKey(root+'/import.key'));
  const manifest=JSON.parse(await readFile(manifestFile,'utf8'));
  for(const name of ['coachflow_ai_beta_state','coachflow_ai_usage','coachflow_ai_reservations','coachflow_ai_credit_lots','coachflow_ai_credit_ledger']){
   const table=manifest.state.tables.find(t=>t.schema==='public'&&t.name===name);assert.ok(table);const actual=(await db.query(rowSummarySql(table))).rows[0];check(actual.count===table.count&&actual.checksum===table.checksum,'Financial/legacy snapshot unchanged: '+name);financial.push({table:name,count:actual.count,checksumMatches:true});
  }
 }finally{await unlink(manifestFile).catch(()=>{});await rmdir(temporary);}
 const names=(await run('docker',['ps','--format','{{.Names}}'])).stdout.trim().split('\n'),containers=[];
 assert.equal(names.length,13);
 for(const name of names){
  const text=(await run('docker',['inspect','--format','{{.State.Running}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} {{.HostConfig.RestartPolicy.Name}} {{.RestartCount}}',name])).stdout.trim(),[running,health,restartPolicy,restartCount]=text.split(' ');
  check(running==='true'&&health==='healthy'&&restartPolicy==='unless-stopped','Healthy/restart policy: '+name);
  const bindings=JSON.parse((await run('docker',['inspect','--format','{{json .HostConfig.PortBindings}}',name])).stdout);
  for(const entries of Object.values(bindings??{}))for(const b of entries??[])check(b.HostIp==='127.0.0.1'||['80','443'].includes(b.HostPort),'No published administrative port: '+name);
  containers.push({name,health,restartPolicy,restartCount:Number(restartCount)});
 }
 const cpu=async()=>{const n=(await readFile('/proc/stat','utf8')).split('\n')[0].trim().split(/\s+/).slice(1).map(Number);return{total:n.slice(0,8).reduce((a,b)=>a+b,0),idle:n[3]+n[4]};};
 const start=await cpu();for(let i=0;i<5;i++){await https('coachmode.ru','/readyz');await new Promise(r=>setTimeout(r,1000));}const end=await cpu();
 const mem=await readFile('/proc/meminfo','utf8'),memory={totalMiB:Math.round(Number(/MemTotal:\s+(\d+)/.exec(mem)[1])/1024),availableMiB:Math.round(Number(/MemAvailable:\s+(\d+)/.exec(mem)[1])/1024)};
 const counts=(await db.query('SELECT (SELECT count(*) FROM auth.users) users,(SELECT count(*) FROM clients) clients,(SELECT count(*) FROM workouts) workouts,(SELECT count(*) FROM workout_exercises) workoutExercises,(SELECT count(*) FROM workout_exercise_sets) sets,(SELECT count(*) FROM client_measurements) measurements,(SELECT count(*) FROM storage.objects) storageObjects')).rows[0];
 const result={status:'PASS',at:new Date().toISOString(),checks,counts,financial,containers,memory,cpu:{sampleSeconds:5,load:'readiness probes only',usedPercent:Math.round(1000*(1-(end.idle-start.idle)/(end.total-start.total)))/10},paidCalls:0,paymentsEnabled:false};
 await writeFile(root+'/final-verification.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));
}finally{await db.end();}
