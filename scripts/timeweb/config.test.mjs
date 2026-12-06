import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {parseDocument} from 'yaml';
import {configure} from './configure.mjs';
import {encryptFile,decryptFile} from './archive.mjs';
import {supabaseEnvironmentId} from '../../src/lib/deploymentIdentity.ts';
import {needsExplicitPlatformTransfer} from './inventory.mjs';
test('platform migration history is not a job; actual platform secrets/hooks still block',()=>{
 assert.equal(needsExplicitPlatformTransfer({schema:'supabase_functions',name:'migrations',count:'2'}),false);
 for(const [schema,name]of [['supabase_functions','hooks'],['vault','secrets'],['cron','job'],['net','http_request_queue'],['pgsodium_masks','private_values']])assert.equal(needsExplicitPlatformTransfer({schema,name,count:'1'}),true);
});
test('all upstream container images use the digests qualified on the real host',async()=>{
 const lock=JSON.parse(await readFile('deploy/selfhosted/images.lock.json','utf8'));
 const doc=parseDocument(await readFile('deploy/timeweb/coachflow.compose.yml','utf8'),{customTags:[{tag:'!reset',collection:'seq',resolve:seq=>seq}]}).toJS();
 for(const[name,value]of Object.entries(lock.services)){assert.match(value.image,/@sha256:[a-f0-9]{64}$/);assert.equal(doc.services[name].image,value.image);}
});
test('encrypted archives reject tampering and wrong keys',async()=>{await mkdir('output/timeweb-m46',{recursive:true});const dir=await mkdtemp(resolve('output/timeweb-m46/crypto-')),key=randomBytes(32);await writeFile(join(dir,'raw'),'synthetic financial history');await encryptFile(join(dir,'raw'),join(dir,'encrypted'),key);await decryptFile(join(dir,'encrypted'),join(dir,'restored'),key);assert.equal(await readFile(join(dir,'restored'),'utf8'),'synthetic financial history');await assert.rejects(decryptFile(join(dir,'encrypted'),join(dir,'wrong'),randomBytes(32)));const bytes=await readFile(join(dir,'encrypted'));bytes[20]^=1;await writeFile(join(dir,'corrupt'),bytes);await assert.rejects(decryptFile(join(dir,'corrupt'),join(dir,'tampered'),key));});
test('configuration keeps keys server-only, gates paid AI, refuses replacing secrets',async()=>{const dir=await mkdtemp(resolve('output/timeweb-m46/config-'));await writeFile(join(dir,'.env.example'),'POSTGRES_PASSWORD=your-super-secret\nJWT_SECRET=your-super-secret\n');const result=await configure(dir,{appUrl:'https://app.example.ru',apiUrl:'https://api.example.ru',projectId:'timeweb-ru-01'});assert.equal(result.paidAi,false);const text=await readFile(join(dir,'.env'),'utf8'),api=await readFile(join(dir,'coachflow-api.env'),'utf8');assert.match(text,/DISABLE_SIGNUP=true/);assert.match(api,/AI_BETA_PAID_ENABLED=false/);assert.match(text,/SITE_URL=https:\/\/app.example.ru/);assert.ok(!text.includes('your-super-secret'));const publicArgs=await readFile('deploy/timeweb/coachflow.compose.yml','utf8');assert.ok(!publicArgs.includes('VITE_SUPABASE_SERVICE_ROLE'));await assert.rejects(configure(dir,{appUrl:'https://app.example.ru',apiUrl:'https://api.example.ru',projectId:'timeweb-ru-01'}),/overwrite/);});
test('Compose YAML parses with reset ports, no host DB/gateway and no legacy AI writer',async()=>{const doc=parseDocument(await readFile('deploy/timeweb/coachflow.compose.yml','utf8'),{customTags:[{tag:'!reset',collection:'seq',resolve:seq=>seq}]});assert.equal(doc.errors.length,0);const compose=doc.toJS();assert.deepEqual(compose.services['api-gw'].ports,[]);assert.deepEqual(compose.services.supavisor.ports,[]);assert.equal(compose.services['coachflow-api'].environment.AI_STORAGE_MODE,'relational');assert.equal(compose.services['coachflow-api'].read_only,true);const nginx=await readFile('deploy/timeweb/nginx.conf.template','utf8');assert.match(nginx,/proxy_buffering off/);assert.match(nginx,/no-store, no-transform/);assert.match(nginx,/location \/api\//);});
test('self-hosted Android uses explicit environment identity and preserves cloud defaults',()=>{assert.equal(supabaseEnvironmentId('https://hcmkxgdavtxeeekvucis.supabase.co'),'hcmkxgdavtxeeekvucis');assert.equal(supabaseEnvironmentId('https://api.example.ru','timeweb-ru-01'),'timeweb-ru-01');assert.throws(()=>supabaseEnvironmentId('https://api.example.ru'));assert.throws(()=>supabaseEnvironmentId('https://api.example.ru','../foreign'));});
