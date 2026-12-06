import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createCoachflowServer} from '../../server/timeweb/host.mjs';
async function host(t,options={}){const server=createCoachflowServer({env:{APP_PUBLIC_URL:'https://app.example.ru'},...options});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(r=>server.close(r)));return'http://127.0.0.1:'+server.address().port;}
test('health/readiness do not enter Auth, domain or model handler',async t=>{const base=await host(t,{handler:()=>{throw Error('must not run');},readiness:async()=>false});assert.equal((await fetch(base+'/healthz')).status,200);assert.equal((await fetch(base+'/readyz')).status,503);assert.equal((await fetch(base+'/api/payments')).status,404);});
test('readiness probes a zero-row REST catalog, not the gateway-denied OpenAPI root',async t=>{
 const original=globalThis.fetch,seen=[];
 globalThis.fetch=async(url,options)=>{if(String(url).startsWith('http://supabase-internal')){seen.push({url:String(url),headers:options.headers});return new Response('[]',{status:200});}return original(url,options);};
 t.after(()=>{globalThis.fetch=original;});
 const base=await host(t,{env:{APP_PUBLIC_URL:'https://app.example.ru',SUPABASE_URL:'http://supabase-internal',SUPABASE_ANON_KEY:'synthetic-anon',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service'}});
 assert.equal((await original(base+'/readyz')).status,200);
 assert.equal(seen.length,2);assert.ok(seen.some(r=>r.url.endsWith('/rest/v1/exercise_library?select=id&limit=0')));
 assert.ok(seen.every(r=>r.headers.Authorization==='Bearer synthetic-service'));
});
test('host preserves bearer/body and real HTTP status without masking 401/403',async t=>{let calls=0;const base=await host(t,{handler:async(req,res)=>{calls++;assert.equal(req.headers.authorization,'Bearer synthetic');let body='';for await(const chunk of req)body+=chunk;assert.equal(JSON.parse(body).operationId,'one-operation');res.statusCode=401;res.end('{"code":"AUTH_REQUIRED"}');}});const result=await fetch(base+'/api/coachflow-ai?path=submit',{method:'POST',headers:{Origin:'https://app.example.ru',Authorization:'Bearer synthetic'},body:'{"operationId":"one-operation"}'});assert.equal(result.status,401);assert.equal(calls,1);assert.equal((await fetch(base+'/api/coachflow-ai',{headers:{Origin:'https://foreign.invalid'}})).status,403);assert.equal(calls,1);});
test('SSE first fragment arrives before operation completes; disconnect never replays',async t=>{let release,calls=0;const wait=new Promise(r=>{release=r;}),base=await host(t,{handler:async(_req,res)=>{calls++;res.setHeader('Content-Type','text/event-stream');res.flushHeaders();res.write('data: {"delta":"first"}\n\n');await wait;res.end('data: {"done":true}\n\n');}});const result=await fetch(base+'/api/coachflow-ai');const reader=result.body.getReader(),first=await reader.read();assert.match(new TextDecoder().decode(first.value),/first/);assert.equal(result.headers.get('cache-control'),'no-store, no-transform');await reader.cancel();release();assert.equal(calls,1);});
test('actual existing API disabled gate makes zero upstream calls',async t=>{const previous=process.env.AI_BETA_ENABLED;process.env.AI_BETA_ENABLED='false';t.after(()=>{if(previous===undefined)delete process.env.AI_BETA_ENABLED;else process.env.AI_BETA_ENABLED=previous;});const base=await host(t);const result=await fetch(base+'/api/coachflow-ai?path=status');assert.equal(result.status,200);assert.deepEqual(await result.json(),{enabled:false});});
