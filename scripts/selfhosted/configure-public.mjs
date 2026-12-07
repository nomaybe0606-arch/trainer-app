import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';

export function publicConfiguration(template){
 assert.equal((template.match(/listen 443 ssl;/g)??[]).length,2,'Both public HTTPS hosts required');
 assert.ok(!/coachmode_(?:closed_denied|admin_ip)|closed-access|\ballow\s|\bdeny\s/.test(template),'Do not retain a transport IP gate');
 // Keep the existing loopback-only health/test listener; access is equal on 443.
 return template.replaceAll('listen 443 ssl;','listen 443 ssl;\n  listen 8443 ssl;');
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename)){
 const stack=process.argv[2];
 assert.equal(resolve(stack??''),'/opt/coachmode/production-ready');
 assert.match(await readFile(join(stack,'.env'),'utf8'),/^COACHFLOW_PROJECT_ID=beget-coachmode-production$/m);
 const template=await readFile(new URL('../../deploy/timeweb/nginx.conf.template',import.meta.url),'utf8');
 await writeFile(join(stack,'public-nginx.conf.template'),publicConfiguration(template),{mode:0o600});
 console.log('Production HTTPS configuration generated: no IP whitelist; API origin checks retained');
}
