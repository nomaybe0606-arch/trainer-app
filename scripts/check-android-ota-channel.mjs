import assert from 'node:assert/strict';
import {request} from 'node:https';
import {once} from 'node:events';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync} from 'node:fs';
import {createHash,verify} from 'node:crypto';
const root='output/android-ota',ca=readFileSync(root+'/keys/test-https-public.pem'),key=readFileSync(root+'/keys/test-ota-public.pem');
const {server}=await import('./serve-android-ota-test.mjs');if(!server.listening)await once(server,'listening');
const checks=[],check=(ok,label)=>{assert.ok(ok,label);checks.push({label,status:'PASS'});};
const get=(path,method='GET')=>new Promise((resolve,reject)=>{const r=request({hostname:'127.0.0.1',port:48761,path,method,ca,headers:{Origin:'https://localhost'}},response=>{const chunks=[];response.on('data',c=>chunks.push(c));response.on('end',()=>resolve({status:response.statusCode,headers:response.headers,body:Buffer.concat(chunks)}));});r.on('error',reject);r.end();});
try {
 check((await get('/health')).status===200,'HTTPS works with explicitly trusted test certificate');
 const metadata=await get('/channels/coachflow-test.json');check(metadata.status===200&&metadata.headers['access-control-allow-origin']==='https://localhost','Local test channel serves JSON to native WebView origin');
 const envelope=JSON.parse(metadata.body),payload=Buffer.from(envelope.payload,'base64');
 check(verify('RSA-SHA256',payload,key,Buffer.from(envelope.signature,'base64')),'Delivered metadata signature verifies');
 const release=JSON.parse(payload),zip=await get(new URL(release.url).pathname);
 check(zip.status===200&&createHash('sha256').update(zip.body).digest('hex')===release.checksum,'Delivered ZIP matches signed checksum');
 check(verify('RSA-SHA256',zip.body,key,Buffer.from(release.signature,'base64')),'Delivered ZIP RSA signature matches native verification algorithm');
 const damaged=Buffer.from(zip.body);damaged[0]^=1;check(!verify('RSA-SHA256',damaged,key,Buffer.from(release.signature,'base64')),'Damaged ZIP cannot pass signature check');
 check((await get('/keys/test-ota-private.pem')).status===404,'Signing keys are outside served routes');
 check((await get('/channels/coachflow-test.json','POST')).status===405,'Channel cannot be modified over HTTP');
 const baseline=JSON.parse(readFileSync(root+'/web/baseline/app-version.json','utf8'));
 const candidates=readdirSync(root+'/web',{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>root+'/web/'+d.name+'/app-version.json').filter(p=>existsSync(p)).map(p=>JSON.parse(readFileSync(p,'utf8')));
 const candidate=candidates.find(c=>'cf-'+c.buildId===release.bundleId);assert(candidate,'Signed channel bundle must match an existing reviewed web build');
 check(baseline.buildId!==candidate.buildId&&release.bundleId==='cf-'+candidate.buildId,'Candidate React build differs from bundled APK baseline');
 mkdirSync('supabase/attestation/evidence/android_ota_20261014',{recursive:true});writeFileSync('supabase/attestation/evidence/android_ota_20261014/https-channel-tests.json',JSON.stringify({status:'PASS',checks,native_download_tested:false,cloud_deployment:false},null,2));
 console.log('Local signed HTTPS channel checks PASS:',checks.length);
}finally{await new Promise(resolve=>server.close(resolve));server.closeAllConnections();}
