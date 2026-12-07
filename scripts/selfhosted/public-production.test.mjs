import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parseDocument} from 'yaml';
import {publicConfiguration} from './configure-public.mjs';

test('public HTTPS removes the transport gate while preserving API protections',async()=>{
 const output=publicConfiguration(await readFile('deploy/timeweb/nginx.conf.template','utf8'));
 assert.equal((output.match(/listen 443 ssl;/g)??[]).length,2);
 assert.equal((output.match(/listen 8443 ssl;/g)??[]).length,2);
 assert.doesNotMatch(output,/closed-access|coachmode_closed_denied|coachmode_admin_ip|\ballow\s|\bdeny\s/);
 for(const rule of ['if ($api_origin_denied) { return 403; }','proxy_next_upstream off;','proxy_buffering off;','ssl_protocols TLSv1.2 TLSv1.3;'])assert.ok(output.includes(rule));
 assert.ok(output.includes('location / { return 404; }'),'Supabase admin root stays closed');
});
test('public overlay closes signup and publishes only frontend HTTPS, retaining loopback diagnostics',async()=>{
 const d=parseDocument(await readFile('deploy/selfhosted/public-production.compose.yml','utf8'),{customTags:[{tag:'!override',collection:'seq',resolve:seq=>seq}]}).toJS();
 assert.deepEqual(Object.keys(d.services).sort(),['auth','coachflow-web']);
 assert.equal(d.services.auth.environment.GOTRUE_DISABLE_SIGNUP,'true');
 assert.equal(d.services.auth.environment.GOTRUE_MAILER_AUTOCONFIRM,'false');
 const web=d.services['coachflow-web'];assert.deepEqual(web.ports,['0.0.0.0:80:80','0.0.0.0:443:443','127.0.0.1:55480:80','127.0.0.1:55443:8443']);
 assert.equal(web.volumes.length,1);assert.equal(web.volumes[0].source,'./public-nginx.conf.template');
 assert.equal(web.volumes[0].bind.create_host_path,false);
});
test('public generator refuses drift or an embedded old whitelist',()=>{
 assert.throws(()=>publicConfiguration('listen 443 ssl;'),/Both public/);
 assert.throws(()=>publicConfiguration('listen 443 ssl;\nlisten 443 ssl;\ninclude closed-access;'),/IP gate/);
});
