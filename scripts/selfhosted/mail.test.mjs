import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from 'yaml';

test('mail templates use the existing internal web service without publishing another port',async()=>{
 const d=parse(await readFile('deploy/selfhosted/mail.compose.yml','utf8'));
 assert.deepEqual(Object.keys(d.services).sort(),['auth','coachflow-web']);
 for(const service of Object.values(d.services))assert.equal(service.ports,undefined);
 const env=d.services.auth.environment;assert.equal(env.GOTRUE_SMTP_LOGGING_ENABLED,'false');
 assert.equal(env.GOTRUE_DISABLE_SIGNUP,undefined,'Mail overlay cannot reopen registration');
 for(const [k,v]of Object.entries(env).filter(([k])=>k.startsWith('GOTRUE_MAILER_TEMPLATES_')))assert.match(v,/^http:\/\/coachflow-web:8081\/[a-z-]+\.html$/,k);
 const nginx=await readFile('deploy/selfhosted/mail-nginx.conf','utf8');assert.match(nginx,/listen 8081;/);assert.doesNotMatch(nginx,/proxy_pass|listen 443|listen 80;/);
});
test('Russian Auth messages contain the actual GoTrue action URL without external assets or tracking',async()=>{
 for(const name of ['confirmation','recovery','invite','magic-link','email-change']){
  const html=await readFile(`deploy/selfhosted/mail-templates/${name}.html`,'utf8');
  assert.match(html,/lang="ru"/);assert.match(html,/CoachMode/);assert.match(html,/href="\{\{ \.ConfirmationURL \}\}"/);
  assert.doesNotMatch(html,/<script|<img|https?:\/\/|CoachFlow|CoachMate/i);
 }
});
