import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync,cpSync,readdirSync} from 'node:fs';
import {createHash,sign,verify,randomUUID,createPublicKey} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {identityGate,apiKeys,BASE,TARGET} from './pro-trial-hosted-tools.mjs';
const root=resolve('output/android-ota'),out=resolve('output/android-ota/v4-20261022');
assert(!existsSync(out),'Do not overwrite prepared immutable run');
const pub=readFileSync(root+'/keys/test-ota-public.pem'),key=readFileSync(root+'/keys/test-ota-private.pem');
assert.equal(createPublicKey(key).export({type:'spki',format:'pem'}).trim(),pub.toString().trim());
const old=readFileSync(root+'/channel/channels/coachflow-test.json');const oldEnv=JSON.parse(old),oldPayload=Buffer.from(oldEnv.payload,'base64');
assert(verify('RSA-SHA256',oldPayload,pub,Buffer.from(oldEnv.signature,'base64')));
assert.equal(JSON.parse(oldPayload).sequence,9);
identityGate();const {anon}=apiKeys();mkdirSync(out,{recursive:true});writeFileSync(out+'/prior-channel.json',old);
const web=out+'/healthy',fault=out+'/fault';
const env={...process.env,VITE_DATA_PROVIDER:'supabase',VITE_COACHFLOW_PROFILE:'test',VITE_SUPABASE_URL:BASE,VITE_SUPABASE_ANON_KEY:anon,VITE_WEB_APP_URL:'https://127.0.0.1:48761/auth'};
execFileSync(process.execPath,['node_modules/vite/bin/vite.js','build','--outDir',web,'--emptyOutDir'],{env,windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:120000});
function inspect(p){for(const n of readdirSync(p,{withFileTypes:true})){if(n.isDirectory())inspect(p+'/'+n.name);else if(/\.(js|json|html)$/.test(n.name))assert(!readFileSync(p+'/'+n.name,'utf8').includes('hcmkxgdavtxeeekvucis'),'Production ref in Test bundle');}}
inspect(web);cpSync(web,fault,{recursive:true});
const build=JSON.parse(readFileSync(web+'/app-version.json'));const bad= randomUUID();
writeFileSync(fault+'/app-version.json',JSON.stringify({app:'coachflow',buildId:bad}));
const entry=readFileSync(fault+'/index.html','utf8').match(/<script[^>]*type="module"[^>]*src="([^"]+)"/)[1];assert(entry.startsWith('/assets/'));
writeFileSync(fault+entry,'throw new Error("Intentional isolated Test v4 OTA startup fault");');
const zipScript=out+'/zip.ps1';writeFileSync(zipScript,'param([string]$Source,[string]$Destination)\nAdd-Type -AssemblyName System.IO.Compression.FileSystem\n[IO.Compression.ZipFile]::CreateFromDirectory($Source,$Destination,[IO.Compression.CompressionLevel]::Optimal,$false)\n');
const sha=b=>createHash('sha256').update(b).digest('hex');
const releases=[];for(const [label,id,sequence] of [['healthy',build.buildId,10],['fault',bad,11]]){
 const bundleId='cf-'+id,zip=root+'/channel/bundles/'+bundleId+'.zip';assert(!existsSync(zip));
 execFileSync('C:/Users/Владик/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe',['-NoProfile','-NonInteractive','-File',zipScript,out+'/'+label,zip],{windowsHide:true,stdio:['ignore','pipe','pipe'],timeout:90000});
 const data=readFileSync(zip);const payload={format:1,applicationId:'com.coachflow.app.test',environment:'test',channel:'coachflow-test',supabaseRef:TARGET,runtime:'coachflow-cap8-ota1',apiContract:'trial-v1',minVersionCode:4,maxVersionCode:4,bundleId,sequence,url:'https://127.0.0.1:48761/bundles/'+bundleId+'.zip',checksum:sha(data),signature:sign('RSA-SHA256',data,key).toString('base64')};
 const bytes=Buffer.from(JSON.stringify(payload)),envelope={payload:bytes.toString('base64'),signature:sign('RSA-SHA256',bytes,key).toString('base64')};
 assert(verify('RSA-SHA256',data,pub,Buffer.from(payload.signature,'base64')));assert(verify('RSA-SHA256',bytes,pub,Buffer.from(envelope.signature,'base64')));
 writeFileSync(out+'/'+label+'-release.json',JSON.stringify(payload,null,2));writeFileSync(out+'/'+label+'-envelope.json',JSON.stringify(envelope));releases.push({label,bundleId,sequence,sha256:payload.checksum,zipBytes:data.length});
}
writeFileSync(out+'/prepared.json',JSON.stringify({preparedAt:new Date().toISOString(),releases,testOnly:true,nativeVersion:4,channelActivated:false},null,2));console.log(JSON.stringify({status:'PASS prepared signed native4 Test-only releases',releases,channelChanged:false,nativeAssetsChanged:false}));
