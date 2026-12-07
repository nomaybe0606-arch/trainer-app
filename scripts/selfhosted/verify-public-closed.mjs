import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {request} from 'node:https';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {connect} from '../timeweb/migrate.mjs';
assert.equal(process.env.COACHFLOW_PROJECT_ID,'beget-coachmode-qa');
assert.equal(new URL(process.env.TARGET_DATABASE_URL).hostname,'127.0.0.1');
const stack='/opt/coachmode/qa',checks=[],check=(v,label)=>{assert.ok(v,label);checks.push(label);};
const db=await connect(process.env.TARGET_DATABASE_URL),run=promisify(execFile);
async function https(host,path,{method='GET',body,headers={}}={}){
 return new Promise((ok,no)=>{const req=request({hostname:'127.0.0.1',port:55443,servername:host,path,method,headers:{Host:host,Origin:'https://coachmode.ru',...headers}},res=>{const parts=[];res.on('data',b=>parts.push(b));res.on('end',()=>ok({status:res.statusCode,text:Buffer.concat(parts).toString()}));});req.setTimeout(15000,()=>req.destroy(Error('HTTPS timeout')));req.on('error',no);req.end(body);});
}
const anonymous={apikey:process.env.SUPABASE_ANON_KEY,Authorization:'Bearer '+process.env.SUPABASE_ANON_KEY};
try{
 check((await db.query('SELECT id FROM coachflow_migration_control.identity')).rows[0].id==='beget-coachmode-qa','Isolated synthetic target identity');
 const before=Number((await db.query('SELECT count(*) n FROM auth.users')).rows[0].n);
 const settings=await https('db.coachmode.ru','/auth/v1/settings',{headers:anonymous});
 const values=JSON.parse(settings.text);check(settings.status===200&&values.disable_signup===true,'Signup disabled in actual Auth service');
 check(values.mailer_autoconfirm===false,'QA automatic email confirmation disabled');
 const denied=await https('db.coachmode.ru','/auth/v1/signup',{method:'POST',headers:{...anonymous,'Content-Type':'application/json'},body:JSON.stringify({email:'closed-'+randomUUID()+'@example.invalid',password:randomUUID()+'Test'})});
 const denial=JSON.parse(denied.text),denialCode=denial.error_code??denial.code;
 await writeFile(stack+'/signup-denied-20261207.json',JSON.stringify({status:denied.status,errorCode:denialCode}),{mode:0o600});
 check([400,403,422].includes(denied.status)&&denialCode==='signup_disabled','Actual signup request rejected with signup_disabled');
 check(Number((await db.query('SELECT count(*) n FROM auth.users')).rows[0].n)===before,'Denied signup created no Auth user');
 const {owner,clientId}=JSON.parse(await readFile(stack+'/synthetic-users.json','utf8'));assert.ok(owner.email.endsWith('@example.invalid'));
 const c=createClient(process.env.SUPABASE_PUBLIC_URL,process.env.SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}),login=await c.auth.signInWithPassword({email:owner.email,password:owner.password});assert.equal(login.error,null);
 const auth={...anonymous,Authorization:'Bearer '+login.data.session.access_token,'Content-Type':'application/json'};
 const clients=await https('db.coachmode.ru','/rest/v1/rpc/list_my_clients',{method:'POST',body:'{}',headers:auth});
 check(clients.status===200&&JSON.parse(clients.text).some(c=>c.id===clientId),'Authenticated Supabase HTTPS read works');
 const anon=await https('db.coachmode.ru','/rest/v1/clients?select=id',{headers:anonymous});
 check([401,403].includes(anon.status)||(anon.status===200&&JSON.parse(anon.text).length===0),'Anonymous REST cannot read synthetic clients');
 check((await https('coachmode.ru','/app')).status===200,'Frontend served with public certificate');
 check((await https('coachmode.ru','/readyz')).status===200,'Backend readiness behind HTTPS');
 const ai=await https('coachmode.ru','/api/coachflow-ai?path=status',{headers:auth});
 check(ai.status===200&&JSON.parse(ai.text).enabled===true&&JSON.parse(ai.text).paidEnabled===false,'Owner-only AI remains available without paid access');
 for(const path of ['/studio','/pg','/admin'])check((await https('db.coachmode.ru',path)).status===404,'Internal route is not exposed: '+path);
 const info=JSON.parse((await run('docker',['inspect','beget-coachmode-qa-coachflow-web-1'])).stdout)[0];
 const network=Object.entries(info.NetworkSettings.Networks)[0];
 const adminIp=/\s([\d.]+)\/32 1;/.exec(await readFile(stack+'/closed-access.conf','utf8'))[1];
 const dockerfile=await readFile('/opt/coachmode/source/deploy/timeweb/Dockerfile','utf8'),image=/^ARG NODE_IMAGE=(.+)$/m.exec(dockerfile)[1];
 // A separate container has an untrusted source address even on the Docker LAN.
 // It uses normal CA verification and tries spoofing the allowed IP in a header.
 const code=`import https from 'node:https';const out=[];for(const host of ['coachmode.ru','db.coachmode.ru'])for(const spoof of [false,true]){const status=await new Promise((ok,no)=>{const r=https.request({hostname:${JSON.stringify(network[1].IPAddress)},port:443,servername:host,path:'/',headers:{Host:host,...(spoof?{'X-Forwarded-For':${JSON.stringify(adminIp)}}:{})}},s=>{s.resume();s.on('end',()=>ok(s.statusCode));});r.on('error',no);r.end();});out.push({host,spoof,status});}console.log(JSON.stringify(out));`;
 const probe=JSON.parse((await run('docker',['run','--rm','--network',network[0],'--read-only',image,'node','--input-type=module','-e',code],{timeout:30000})).stdout);
 check(probe.length===4&&probe.every(r=>r.status===403),'Untrusted source denied on both public vhosts, including spoofed X-Forwarded-For');
 check(Number((await db.query('SELECT count(*) n FROM coachflow_ai_usage')).rows[0].n)===0,'No model usage created');
 check(Number((await db.query('SELECT count(*) n FROM coachflow_ai_reservations')).rows[0].n)===0,'No financial reservation created');
 const result={status:'PASS',checks,untrustedProbe:probe,paidCalls:0,realDataImported:false,tlsVerification:'standard Node CA roots; no exceptions'};
 await writeFile(stack+'/https-20261207.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));
}finally{await db.end();}
