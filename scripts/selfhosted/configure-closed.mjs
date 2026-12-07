import assert from 'node:assert/strict';
import {isIP} from 'node:net';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
export function closedConfiguration(template,adminIp){
 assert.equal(isIP(adminIp),4,'One exact administrative IPv4 address required');
 assert.ok(!['0.0.0.0','127.0.0.1'].includes(adminIp),'Public SSH peer required');
 assert.equal((template.match(/listen 443 ssl;/g)??[]).length,2,'Both HTTPS virtual hosts must be gated');
 const nginx='include /etc/nginx/closed-access.conf;\n'+template.replaceAll('listen 443 ssl;','listen 443 ssl;\n  listen 8443 ssl;\n  if ($coachmode_closed_denied) { return 403; }');
 const access=`# Private generated gate; never trust X-Forwarded-For.\ngeo $coachmode_admin_ip {\n default 0;\n ${adminIp}/32 1;\n}\nmap "$server_port:$coachmode_admin_ip" $coachmode_closed_denied {\n default 1;\n "443:1" 0;\n "8443:0" 0;\n "8443:1" 0;\n}\n`;
 return{nginx,access};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename)){
 const[stack,adminIp]=process.argv.slice(2);
 const env=await readFile(join(stack,'.env'),'utf8');assert.match(env,/^COACHFLOW_PROJECT_ID=beget-coachmode-qa$/m,'Only the isolated QA stack is supported');
 const template=await readFile(new URL('../../deploy/timeweb/nginx.conf.template',import.meta.url),'utf8');
 const{nginx,access}=closedConfiguration(template,adminIp);
 await writeFile(join(stack,'closed-nginx.conf.template'),nginx,{mode:0o600});await writeFile(join(stack,'closed-access.conf'),access,{mode:0o600});
 console.log('Closed HTTPS gate generated: exact SSH peer on public 443; private 8443 remains loopback-only');
}
