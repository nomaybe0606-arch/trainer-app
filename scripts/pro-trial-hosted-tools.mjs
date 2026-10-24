import {execFileSync} from 'node:child_process';import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import {randomUUID,randomBytes,createHash} from 'node:crypto';
export const TARGET='njoazsdgeehxvaieyodw';export const BASE=`https://${TARGET}.supabase.co`;
const evidenceOverride=process.env.COACHFLOW_TRIAL_EVIDENCE;
if(evidenceOverride&&evidenceOverride!=='supabase/attestation/evidence/backup_restore_20261020/regressions')throw Error('Unsupported test evidence override');
export const EVIDENCE=evidenceOverride??'supabase/attestation/evidence/pro_trial_hosted_20261013';mkdirSync(EVIDENCE,{recursive:true});
export function cli(args){try{return execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js',...args],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe'],maxBuffer:12*1024*1024});}catch(e){throw new Error('Explicit test CLI call failed: '+String(e.stderr??'').slice(-600));}}
export function sql(query){query='/* Explicit isolated test SQL */'+String.fromCharCode(10)+query;return JSON.parse(cli(['db','query','--linked','--project-ref',TARGET,'--output','json',query])).rows??[];}
export function identityGate(){const p=JSON.parse(cli(['projects','list','--output','json'])).find(p=>(p.ref??p.id)===TARGET);if(p?.name!=='DELETE-ME-CoachFlow'||p.status!=='ACTIVE_HEALTHY')throw new Error('Test identity/health gate failed');}
export const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
export function reviewedHashes(){const manifest=JSON.parse(readFileSync('supabase/rehearsal/pro-trial-test/manifest.json','utf8'));if(manifest.target!==TARGET)throw new Error('Manifest target mismatch');for(const m of manifest.migrations)if(createHash('sha256').update(readFileSync('supabase/migrations/'+m.file)).digest('hex')!==m.sha256)throw new Error('Migration hash changed: '+m.file);return manifest;}
export function apiKeys(){const keys=JSON.parse(cli(['projects','api-keys','--project-ref',TARGET,'--output','json','--reveal']));const result={anon:keys.find(k=>k.name==='anon')?.api_key,service:keys.find(k=>k.name==='service_role')?.api_key};for(const value of Object.values(result)){if(!value)throw new Error('Required test API key unavailable');const payload=JSON.parse(Buffer.from(value.split('.')[1],'base64url'));if(payload.ref!==TARGET)throw new Error('API key target mismatch');}return result;}
export async function request(keys,path,{method='GET',body,token,admin=false,headers={}}={}){
 const u=new URL(path,BASE);if(u.origin!==BASE)throw new Error('Only isolated test HTTP origin permitted');
 const key=admin?keys.service:keys.anon;const r=await fetch(u,{method,redirect:'error',signal:AbortSignal.timeout(25000),headers:{apikey:key,Authorization:`Bearer ${token??key}`,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
 const text=await r.text();let data;try{data=text?JSON.parse(text):null;}catch{data={message:'Non-JSON response'};}
 return {status:r.status,ok:r.ok,data};
}
export function must(r,label){if(!r.ok)throw new Error(label+': HTTP '+r.status+' '+(r.data?.code??r.data?.error_code??'')+' '+(r.data?.message??r.data?.msg??r.data?.error_description??''));return r.data;}
export async function createFixture(keys,tag,label,id){const password=randomBytes(24).toString('base64url')+'aA1!';const email=`cf-trial-${tag}-${label}@example.com`;const user=must(await request(keys,'/auth/v1/admin/users',{admin:true,method:'POST',body:{id,email,password,email_confirm:true,user_metadata:{coachflow_trial_test_run:tag,first_name:'Fixture',last_name:label}}}),'Create synthetic fixture');if(id&&user.id!==id)throw new Error('Auth did not respect fixed synthetic ID');return {id:user.id,email,password,label};}
export function assertOwn(user,tag){const r=sql(`SELECT id FROM auth.users WHERE id=${quote(user.id)}::uuid AND raw_user_meta_data->>'coachflow_trial_test_run'=${quote(tag)}`);if(r.length!==1)throw new Error('Mutation scope not an owned fixture');}
export async function signin(keys,user){return must(await request(keys,'/auth/v1/token?grant_type=password',{method:'POST',body:{email:user.email,password:user.password}}),'Real sign-in');}
export function save(name,value){writeFileSync(`${EVIDENCE}/${name}`,JSON.stringify(value,null,2));}
