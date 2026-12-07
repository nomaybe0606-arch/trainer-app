import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile,chmod,access} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {bootstrap} from '../timeweb/bootstrap.mjs';
import {configure} from '../timeweb/configure.mjs';
import {closedConfiguration} from './configure-closed.mjs';

export async function prepareProduction(directory,adminIp,{cache}={}) {
 directory=resolve(directory);
 // Never reuse an initialized QA volume or overwrite existing credentials.
 await assert.rejects(access(directory),{code:'ENOENT'});
 await mkdir(directory,{mode:0o700});
 await bootstrap(directory,{cache});
 const result=await configure(directory,{appUrl:'https://coachmode.ru',apiUrl:'https://db.coachmode.ru',projectId:'beget-coachmode-production'});
 for(const name of ['public-closed.compose.yml','mail.compose.yml','mail-nginx.conf'])await copyFile(new URL('../../deploy/selfhosted/'+name,import.meta.url),join(directory,name));
 await mkdir(join(directory,'mail-templates'),{mode:0o755});
 for(const name of ['confirmation','recovery','invite','magic-link','email-change'])await copyFile(new URL('../../deploy/selfhosted/mail-templates/'+name+'.html',import.meta.url),join(directory,'mail-templates',name+'.html'));
 const {nginx,access:gate}=closedConfiguration(await readFile(new URL('../../deploy/timeweb/nginx.conf.template',import.meta.url),'utf8'),adminIp);
 await writeFile(join(directory,'closed-nginx.conf.template'),nginx,{mode:0o600});await writeFile(join(directory,'closed-access.conf'),gate,{mode:0o600});
 let env=await readFile(join(directory,'.env'),'utf8');
 env=env.replace(/^COMPOSE_FILE=.*$/m,'COMPOSE_FILE=docker-compose.yml:coachflow.compose.yml:migration.compose.yml:public-closed.compose.yml:mail.compose.yml');
 await writeFile(join(directory,'.env'),env,{mode:0o600});
 await writeFile(join(directory,'backup.key'),randomBytes(32),{flag:'wx',mode:0o600});
 const state={...result,kind:'inactive-empty-production-target',schemaBaseline:46,containersStarted:false,dataImported:false,qaDirectoryReused:false,requiresQaStop:true,requiresExplicitImportApproval:true};
 await writeFile(join(directory,'PREPARED.json'),JSON.stringify(state,null,2),{mode:0o600});
 await writeFile(join(directory,'DO-NOT-START.txt'),'Inactive target. Stop and snapshot QA, obtain real-data migration approval, verify empty target identity and imported checksums before activation. Never run two full stacks on this server.\n',{mode:0o600});
 await chmod(directory,0o700);
 return state;
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename))console.log(JSON.stringify(await prepareProduction(process.argv[2],process.argv[3],{cache:process.env.COACHFLOW_UPSTREAM_CACHE}),null,2));
