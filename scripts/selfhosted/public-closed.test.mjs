import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseDocument} from 'yaml';
import {closedConfiguration} from './configure-closed.mjs';
test('both public TLS hosts deny unknown IPs while only the loopback-mapped private port bypasses the gate',async()=>{
 const template=await readFile('deploy/timeweb/nginx.conf.template','utf8');
 const {nginx,access}=closedConfiguration(template,'203.0.113.7');
 assert.equal((nginx.match(/if \(\$coachmode_closed_denied\)/g)??[]).length,2);
 assert.equal((nginx.match(/listen 8443 ssl;/g)??[]).length,2);
 assert.match(access,/default 1;/);assert.match(access,/203\.0\.113\.7\/32 1;/);
 assert.match(access,/"443:1" 0;/);assert.doesNotMatch(access,/"443:0" 0;/);
 assert.doesNotMatch(access,/\$http_|0\.0\.0\.0\/0/);
 assert.match(nginx,/proxy_next_upstream off;/);assert.match(nginx,/\.well-known\/acme-challenge/);
});
test('gate generation rejects broad CIDRs, injected configuration and template drift',async()=>{
 const template=await readFile('deploy/timeweb/nginx.conf.template','utf8');
 for(const ip of ['0.0.0.0','127.0.0.1','203.0.113.0/24','::1','203.0.113.7; allow all;'])assert.throws(()=>closedConfiguration(template,ip));
 assert.throws(()=>closedConfiguration(template.replace('listen 443 ssl;','listen 444 ssl;'),'203.0.113.7'));
});
test('public overlay closes Auth at backend and publishes no administrative services',async()=>{
 const d=parseDocument(await readFile('deploy/selfhosted/public-closed.compose.yml','utf8'),{customTags:[{tag:'!override',collection:'seq',resolve:seq=>seq}]}).toJS();
 assert.deepEqual(Object.keys(d.services).sort(),['auth','coachflow-web']);
 assert.equal(d.services.auth.environment.GOTRUE_DISABLE_SIGNUP,'true');assert.equal(d.services.auth.environment.GOTRUE_MAILER_AUTOCONFIRM,'false');
 assert.deepEqual(d.services['coachflow-web'].ports,['0.0.0.0:80:80','0.0.0.0:443:443','127.0.0.1:55480:80','127.0.0.1:55443:8443']);
 assert.ok(d.services['coachflow-web'].volumes.every(v=>v.read_only&&v.bind.create_host_path===false),'Missing gate files must stop startup, not create empty directories');
});
test('renewal uses saved webroot configuration and installs/reloads only a validated certificate',async()=>{
 const renew=await readFile('deploy/timeweb/renew-certificate.sh','utf8'),hook=await readFile('deploy/timeweb/install-certificate.sh','utf8');
 assert.match(renew,/certbot renew --cert-name/);assert.match(renew,/--deploy-hook/);assert.doesNotMatch(renew,/standalone|force-renewal/);
 assert.match(hook,/-checkhost "\$APP_HOST"/);assert.match(hook,/-checkhost "\$API_HOST"/);assert.match(hook,/-checkend 0/);assert.match(hook,/nginx -t/);assert.match(hook,/nginx -s reload/);
 assert.equal((hook.match(/<\/dev\/null/g)??[]).length,2,'Deploy hook must not consume parent SSH stdin');
});
