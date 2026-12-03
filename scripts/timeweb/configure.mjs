import {readFile,writeFile,stat} from 'node:fs/promises';
import {randomBytes,createHmac} from 'node:crypto';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {root} from './bootstrap.mjs';
export function jwt(secret,role){const b=v=>Buffer.from(JSON.stringify(v)).toString('base64url'),now=Math.floor(Date.now()/1000),body=b({alg:'HS256',typ:'JWT'})+'.'+b({role,iss:'supabase',iat:now,exp:now+10*365*86400});return body+'.'+createHmac('sha256',secret).update(body).digest('base64url');}
export async function configure(directory,{appUrl,apiUrl,projectId,rehearsal=false}={}){
 const app=new URL(appUrl),api=new URL(apiUrl);
 for(const url of [app,api])if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||(!rehearsal&&url.protocol!=='https:')||!['https:','http:'].includes(url.protocol))throw Error('Use HTTPS origins without path/credentials');
 if(app.hostname===api.hostname)throw Error('Use separate app and API hostnames');
 if(!/^[a-z0-9][a-z0-9-]{2,62}$/.test(projectId??''))throw Error('Stable COACHFLOW_PROJECT_ID required');
 directory=resolve(directory);
 for(const name of ['.env','coachflow-api.env','migration.env']){try{await stat(join(directory,name));throw Error('Refusing to overwrite existing secrets: '+name);}catch(e){if(e.code!=='ENOENT')throw e;}}
 const secret=randomBytes(48).toString('hex'),anon=jwt(secret,'anon'),service=jwt(secret,'service_role');
 const values={POSTGRES_PASSWORD:randomBytes(32).toString('hex'),JWT_SECRET:secret,ANON_KEY:anon,SERVICE_ROLE_KEY:service,
  DASHBOARD_USERNAME:'coachflow-admin',DASHBOARD_PASSWORD:randomBytes(32).toString('hex'),SECRET_KEY_BASE:randomBytes(64).toString('hex'),REALTIME_DB_ENC_KEY:randomBytes(8).toString('hex'),VAULT_ENC_KEY:randomBytes(16).toString('hex'),PG_META_CRYPTO_KEY:randomBytes(32).toString('hex'),LOGFLARE_PUBLIC_ACCESS_TOKEN:randomBytes(32).toString('hex'),LOGFLARE_PRIVATE_ACCESS_TOKEN:randomBytes(32).toString('hex'),S3_PROTOCOL_ACCESS_KEY_SECRET:randomBytes(32).toString('hex'),
  SITE_URL:app.origin,API_EXTERNAL_URL:api.origin+'/auth/v1',SUPABASE_PUBLIC_URL:api.origin,ADDITIONAL_REDIRECT_URLS:app.origin+'/,'+app.origin+'/?password-recovery=1',
  DISABLE_SIGNUP:'true',ENABLE_EMAIL_AUTOCONFIRM:'false',SMTP_HOST:'',SMTP_USER:'',SMTP_PASS:'',SMTP_ADMIN_EMAIL:'',SMTP_SENDER_NAME:'CoachMate',
  POSTGRES_HOST:'db',POSTGRES_PORT:'5432',PGRST_DB_SCHEMAS:'public',PGRST_DB_EXTRA_SEARCH_PATH:'public,extensions',
  COMPOSE_FILE:'docker-compose.yml:coachflow.compose.yml',COMPOSE_PROJECT_NAME:projectId,COACHFLOW_SOURCE_DIR:root.replaceAll('\\','/'),COACHFLOW_PROJECT_ID:projectId,APP_HOST:app.hostname,API_HOST:api.hostname};
 let text=await readFile(join(directory,'.env.example'),'utf8');
 for(const[k,v]of Object.entries(values)){const line=new RegExp('^'+k+'=.*$','m');text=line.test(text)?text.replace(line,k+'='+v):text+'\n'+k+'='+v;}
 // Defaults remain closed until SMTP, migration verification and cutover are approved.
 await writeFile(join(directory,'.env'),text+'\n',{flag:'wx',mode:0o600});
 let apiText=await readFile(join(root,'deploy/timeweb/coachflow-api.env.example'),'utf8');
 for(const[k,v]of Object.entries({APP_PUBLIC_URL:app.origin,AI_BETA_ALLOWED_ORIGIN:app.origin,SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service}))apiText=apiText.replace(new RegExp('^'+k+'=.*$','m'),k+'='+v);
 await writeFile(join(directory,'coachflow-api.env'),apiText,{flag:'wx',mode:0o600});
 const databaseUrl='postgresql://postgres:'+values.POSTGRES_PASSWORD+'@127.0.0.1:55432/postgres';
 await writeFile(join(directory,'migration.env'),Object.entries({TARGET_DATABASE_URL:databaseUrl,SOURCE_DATABASE_URL:databaseUrl,COACHFLOW_BACKUP_KEY_FILE:join(directory,'backup.key').replaceAll('\\','/'),SUPABASE_PUBLIC_URL:api.origin,SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:service,COACHFLOW_PROJECT_ID:projectId,APP_PUBLIC_URL:app.origin}).map(([k,v])=>k+'='+v).join('\n')+'\n',{flag:'wx',mode:0o600});
 return{directory,appOrigin:app.origin,apiOrigin:api.origin,projectId,signup:false,paidAi:false,secretsPrinted:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const[directory,appUrl,apiUrl,projectId]=process.argv.slice(2);
 console.log(JSON.stringify(await configure(directory,{appUrl,apiUrl,projectId,rehearsal:process.argv.includes('--rehearsal')}),null,2));
}
