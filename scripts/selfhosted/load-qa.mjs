import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {createClient} from '@supabase/supabase-js';
assert.equal(process.env.COACHFLOW_PROJECT_ID,'beget-coachmode-qa');
assert.equal(new URL(process.env.SUPABASE_PUBLIC_URL).hostname,'127.0.0.1');
const root='/opt/coachmode/qa',{owner}=JSON.parse(await readFile(root+'/synthetic-users.json','utf8'));
const c=createClient(process.env.SUPABASE_PUBLIC_URL,process.env.SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const login=await c.auth.signInWithPassword({email:owner.email,password:owner.password});assert.equal(login.error,null);
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),latencies=[],memory=[];
const cpu=async()=>{const line=(await readFile('/proc/stat','utf8')).split('\n')[0].trim().split(/\s+/).slice(1).map(Number);return{total:line.slice(0,8).reduce((a,b)=>a+b,0),idle:line[3]+line[4]};};
let running=true;const sampler=(async()=>{while(running){const text=await readFile('/proc/meminfo','utf8');memory.push({totalKiB:Number(/MemTotal:\s+(\d+)/.exec(text)[1]),availableKiB:Number(/MemAvailable:\s+(\d+)/.exec(text)[1])});await sleep(100);}})();
const before=await cpu(),started=performance.now();
try{await Promise.all(Array.from({length:4},async()=>{for(let i=0;i<80;i++){const t=performance.now();const r=await c.rpc('get_my_entitlement');assert.equal(r.error,null);latencies.push(performance.now()-t);await sleep(100);}}));}
finally{running=false;await sampler;}
const elapsed=performance.now()-started,after=await cpu(),sorted=latencies.toSorted((a,b)=>a-b),minimum=Math.min(...memory.map(m=>m.availableKiB));
const result={status:'PASS',syntheticOnly:true,paidCalls:0,requests:latencies.length,concurrency:4,elapsedMs:elapsed,p50Ms:sorted[Math.floor(sorted.length*.5)],p95Ms:sorted[Math.floor(sorted.length*.95)],maxMs:sorted.at(-1),minimumAvailableMiB:minimum/1024,maximumNonAvailableMiB:(memory[0].totalKiB-minimum)/1024,systemCpuBusyPercent:100*(1-(after.idle-before.idle)/(after.total-before.total)),measurement:'server-local bounded authenticated RPC workload; not a mobile or commercial capacity benchmark'};
await writeFile(root+'/load-result.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));
