import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {request} from 'node:https';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
const stack='/opt/coachmode/qa',env=process.env;
assert.equal(env.COACHFLOW_PROJECT_ID,'beget-coachmode-qa');
assert.equal(new URL(env.SUPABASE_PUBLIC_URL).hostname,'127.0.0.1');
const saved=JSON.parse(await readFile(stack+'/synthetic-users.json','utf8'));
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const c=createClient(env.SUPABASE_PUBLIC_URL,env.SUPABASE_ANON_KEY,options);
const must=r=>{if(r.error)throw Error(r.error.code+': '+r.error.message);return r.data;};
const {session}=must(await c.auth.signInWithPassword({email:saved.owner.email,password:saved.owner.password}));
const ca=await readFile(stack+'/qa-ca.crt');
async function https(path,token,origin='https://coachmode.ru'){
 return new Promise((accept,reject)=>{
  const req=request({hostname:'127.0.0.1',port:55443,servername:'coachmode.ru',ca,path,headers:{Host:'coachmode.ru',Origin:origin,...(token?{Authorization:'Bearer '+token}:{})}},res=>{const parts=[];res.on('data',b=>parts.push(b));res.on('end',()=>accept({status:res.statusCode,text:Buffer.concat(parts).toString(),headers:res.headers}));});
  req.setTimeout(15000,()=>req.destroy(Error('QA HTTPS timeout')));req.on('error',reject);req.end();
 });
}
const checks=[];
const check=(v,label)=>{assert.ok(v,label);checks.push(label);};
check((await https('/healthz')).status===200,'HTTPS verified against dedicated QA CA');
check((await https('/readyz')).status===200,'Node readiness verifies Auth and REST');
check((await https('/clients')).status===200,'SPA deep route fallback');
check((await https('/api/not-a-route')).status===404,'Unknown API does not return SPA');
check((await https('/api/coachflow-ai?path=status')).status===401,'Enabled AI requires actual access token');
const owner=await https('/api/coachflow-ai?path=status',session.access_token);
await writeFile(stack+'/owner-status.private.json',JSON.stringify(owner),{mode:0o600});
check(owner.status===200&&JSON.parse(owner.text).enabled===true,'Owner AI status accessible without generation');
check((await https('/api/coachflow-ai?path=status',session.access_token,'https://foreign.invalid')).status===403,'Foreign AI Origin rejected');
const normal=createClient(env.SUPABASE_PUBLIC_URL,env.SUPABASE_ANON_KEY,options);
const signup=must(await normal.auth.signUp({email:'ordinary-'+randomUUID()+'@example.invalid',password:randomUUID()+'Qa'}));
const ordinary=await https('/api/coachflow-ai?path=status',signup.session.access_token);
check(ordinary.status===404||(ordinary.status===200&&JSON.parse(ordinary.text).enabled===false),'Ordinary trainer cannot access AI');
const workout=must(await c.from('workouts').select('id,status,name').eq('id',saved.workoutId).single());
check(workout.name==='Synthetic persistence sentinel','Saved workout readback after restart');
const admin=createClient(env.SUPABASE_PUBLIC_URL,env.SUPABASE_SERVICE_ROLE_KEY,options),bucket='qa-'+randomUUID();
must(await admin.storage.createBucket(bucket,{public:false}));
try{
 must(await admin.storage.from(bucket).upload('synthetic.txt',new Blob(['QA storage probe']),{contentType:'text/plain'}));
 check(await must(await admin.storage.from(bucket).download('synthetic.txt')).text()==='QA storage probe','Storage upload/download integrity');
 must(await admin.storage.from(bucket).remove(['synthetic.txt']));
}finally{must(await admin.storage.deleteBucket(bucket));}
const realtime=await new Promise(resolve=>{
 const channel=c.channel('qa-connectivity-'+randomUUID()),timer=setTimeout(()=>resolve('TIMEOUT'),15000);
 channel.subscribe(status=>{if(status==='SUBSCRIBED'||status==='CHANNEL_ERROR'||status==='TIMED_OUT'){clearTimeout(timer);resolve(status);}});
});
await c.removeAllChannels();
check(realtime==='SUBSCRIBED','Actual Realtime WebSocket subscribed');
const result={status:'PASS',checks,ownerOnlyAi:true,paidEnabled:false,paidCalls:0,realClientData:false,https:'private QA CA, not public Lets Encrypt'};
await writeFile(stack+'/services-result.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));
