import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {request} from 'node:https';
import {performance} from 'node:perf_hooks';
const run=promisify(execFile),stack='/opt/coachmode/qa',source='/opt/coachmode/source';
assert.equal(process.env.COACHFLOW_PROJECT_ID,'beget-coachmode-qa');
const dir=await mkdtemp(stack+'/sse-probe-'),files=[],ids=[];
const docker=async args=>(await run('docker',args,{maxBuffer:1024*1024})).stdout.trim();
const ca=await readFile(stack+'/qa-ca.crt');
async function get(path,onChunk){return new Promise((ok,no)=>{const start=performance.now(),req=request({hostname:'127.0.0.1',port:55444,servername:'coachmode.ru',ca,path,headers:{Host:'coachmode.ru'}},res=>{let text='',first=null;res.on('data',b=>{if(first===null)first=performance.now()-start;text+=b;onChunk?.(b);});res.on('end',()=>ok({status:res.statusCode,text,firstMs:first,totalMs:performance.now()-start,buffering:res.headers['x-accel-buffering']}));});req.setTimeout(5000,()=>req.destroy(Error('Probe timeout')));req.on('error',no);req.end();});}
try{
 const dockerfile=await readFile(source+'/deploy/timeweb/Dockerfile','utf8'),node=/^ARG NODE_IMAGE=(.+)$/m.exec(dockerfile)[1],nginx=/^ARG NGINX_IMAGE=(.+)$/m.exec(dockerfile)[1];
 const server=dir+'/server.mjs';files.push(server);
 await writeFile(server,`import {createCoachflowServer} from '/app/server/timeweb/host.mjs';let calls=0;const s=createCoachflowServer({handler:async(_req,res)=>{calls++;res.setHeader('Content-Type','text/event-stream');res.flushHeaders();res.write('data: '+JSON.stringify({synthetic:true,calls})+String.fromCharCode(10,10));await new Promise(r=>setTimeout(r,1000));res.end('data: '+JSON.stringify({done:true})+String.fromCharCode(10,10));}});s.listen(3000,'0.0.0.0');`);
 const network=await docker(['inspect','supabase-db','--format','{{range $name,$value := .NetworkSettings.Networks}}{{$name}}{{end}}']);
 const name='coachmode-sse-probe-'+Date.now();
 ids.push(await docker(['run','-d','--name',name,'--network',network,'--label','coachmode.qa-probe=true','-v',source+':/app:ro','-v',dir+':/probe:ro',node,'node','/probe/server.mjs']));
 const config=(await docker(['exec','beget-coachmode-qa-coachflow-web-1','cat','/etc/nginx/conf.d/default.conf'])).replace('server coachflow-api:3000 resolve;','server '+name+':3000 resolve;');
 assert.ok(config.includes('server '+name+':3000 resolve;'));
 const file=dir+'/nginx.conf';files.push(file);await writeFile(file,config);
 ids.push(await docker(['run','-d','--network',network,'--label','coachmode.qa-probe=true','-p','127.0.0.1:55444:443','-v',file+':/etc/nginx/conf.d/default.conf:ro','-v',stack+'/certs:/etc/nginx/certs:ro',nginx]));
 let ready=false;for(let i=0;i<30;i++){try{ready=(await get('/healthz')).status===200;if(ready)break;}catch{}await new Promise(r=>setTimeout(r,100));}assert.equal(ready,true);
 const result=await get('/api/coachflow-ai');assert.equal(result.status,200);
 const events=result.text.split('\n\n').filter(Boolean).map(line=>JSON.parse(line.replace(/^data: /,'')));
 assert.deepEqual(events,[{synthetic:true,calls:1},{done:true}]);assert.ok(result.totalMs-result.firstMs>700,'SSE must arrive before completion');
 const {status:httpStatus,...details}=result;
 const report={status:'PASS',httpStatus,...details,paidCalls:0,syntheticProbe:true,productionNginxConfigurationReused:true};await writeFile(stack+'/sse-result.json',JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report,null,2));
}finally{for(const id of ids.reverse())await docker(['rm','-f',id]).catch(()=>{});for(const file of files)await unlink(file).catch(()=>{});await rmdir(dir).catch(()=>{});}
