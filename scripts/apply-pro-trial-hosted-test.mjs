import {readFileSync,writeFileSync} from 'node:fs';import {randomBytes} from 'node:crypto';
import {TARGET,identityGate,reviewedHashes,apiKeys,sql,quote,request,must,createFixture,signin,save} from './pro-trial-hosted-tools.mjs';
identityGate();const manifest=reviewedHashes();const keys=apiKeys();const tag=randomBytes(6).toString('hex');
const before=sql("SELECT (SELECT count(*) FROM auth.users)::int n,to_regclass('public.trainer_entitlements')::text entitlement")[0];if(before.n!==0||before.entitlement)throw new Error('Unexpected users/trial baseline');
const beta=await createFixture(keys,tag,'beta','2e4e401d-e804-438e-ad89-40d616e3dda4');const legacy=await createFixture(keys,tag,'legacy');
const betaSession=await signin(keys,beta);const legacySession=await signin(keys,legacy);
const betaClient=must(await request(keys,'/rest/v1/clients?select=*',{method:'POST',token:betaSession.access_token,headers:{Prefer:'return=representation'},body:{trainer_id:beta.id,first_name:'Existing beta fixture',last_name:'Test',color_label:'olive'}}),'Old build beta SELECT star before M37')[0];
const oldBuildBefore=must(await request(keys,'/rest/v1/clients?select=*',{token:betaSession.access_token}),'Old build read before M37');
for(let i=0;i<4;i++)must(await request(keys,'/rest/v1/clients',{method:'POST',token:legacySession.access_token,body:{trainer_id:legacy.id,first_name:'Legacy '+i}}),'Legacy fixture client');
const fixtureIds=[beta.id,legacy.id];const scope=sql(`SELECT count(*)::int n FROM auth.users WHERE id=ANY(ARRAY[${fixtureIds.map(quote).join(',')}]::uuid[]) AND raw_user_meta_data->>'coachflow_trial_test_run'=${quote(tag)}`)[0].n;if(scope!==2||sql('SELECT count(*)::int n FROM auth.users')[0].n!==2)throw new Error('Pre-migration fixture scope changed');
for(const name of ['20261010120000_pro_trial_entitlements.sql','20261010130000_enforce_pro_trial_access.sql']){
 const source=readFileSync('supabase/migrations/'+name,'utf8');sql('BEGIN;\n'+source+"\nNOTIFY pgrst, 'reload schema';\nCOMMIT;");console.log('Committed test-only migration:',name);
}
const betaEnt=must(await request(keys,'/rest/v1/rpc/get_my_entitlement',{method:'POST',token:betaSession.access_token,body:{}}),'Beta entitlement');
const legacyEnt=must(await request(keys,'/rest/v1/rpc/get_my_entitlement',{method:'POST',token:legacySession.access_token,body:{}}),'Legacy entitlement');
if(betaEnt.plan!=='pro'||betaEnt.source!=='beta'||betaEnt.trial_started_at!==null)throw new Error('Beta preservation failed');
if(legacyEnt.plan!=='free'||legacyEnt.trial_started_at!==null)throw new Error('Legacy received retroactive trial');
const legacyRoster=must(await request(keys,'/rest/v1/rpc/list_my_clients',{method:'POST',token:legacySession.access_token,body:{}}),'Legacy roster');if(legacyRoster.length!==4||legacyRoster.some(c=>c.access_locked))throw new Error('Legacy conditions unexpectedly changed');
const oldAfter=await request(keys,'/rest/v1/clients?select=*',{token:betaSession.access_token});
save('migrations-and-legacy.json',{target:TARGET,tag,checked_at:new Date().toISOString(),beta:{id:beta.id,entitlement:betaEnt},legacy:{id:legacy.id,entitlement:legacyEnt,accessible_clients:legacyRoster.length},old_build:{before_status:200,before_count:oldBuildBefore.length,after_status:oldAfter.status,after_code:oldAfter.data?.code},fixtures:fixtureIds});
manifest.m36_m37_applied_at=new Date().toISOString();writeFileSync('supabase/rehearsal/pro-trial-test/manifest.json',JSON.stringify(manifest,null,2));
console.log('Real Auth admin + sign-in + PostgREST: legacy/beta PASS; old raw SELECT star after M37 status:',oldAfter.status);
// Delete only this script's synthetic Auth users, through the Auth admin endpoint.
for(const u of [beta,legacy])must(await request(keys,'/auth/v1/admin/users/'+u.id,{method:'DELETE',admin:true}),'Clean own legacy/beta fixture');
console.log('Legacy/beta fixtures removed. No tokens/passwords saved.');
