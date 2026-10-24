import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {TARGET,identityGate,reviewedHashes,apiKeys,createFixture,assertOwn,signin,request,must,sql,quote} from './pro-trial-hosted-tools.mjs';

// Rollback-only SQL experiment, never a public API or a production migration.
identityGate();reviewedHashes();
assert.equal(sql('SELECT count(*)::int AS n FROM auth.users')[0].n,0,'Requires empty disposable Auth');
const keys=apiKeys(),tag='viewprobe'+randomBytes(5).toString('hex');
let u=null,failure=null;const report={target:TARGET,checked_at:new Date().toISOString(),temporary_only:true,transaction:'ROLLBACK',checks:[]};
const check=(v,label)=>{assert.ok(v,label);report.checks.push({label,status:'PASS'});};
try {
 u=await createFixture(keys,tag,'views');const session=await signin(keys,u);
 for(let i=0;i<5;i++)must(await request(keys,'/rest/v1/clients',{method:'POST',token:session.access_token,body:{trainer_id:u.id,first_name:'Temporary view fixture '+i,last_name:'Fixture',color_label:'olive'}}),'Create own view fixture');
 assertOwn(u,tag);
 const rows=sql(`BEGIN;
 LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE;
 CREATE TEMP TABLE cf_view_results(label text, result jsonb); GRANT INSERT,SELECT ON cf_view_results TO authenticated;
 CREATE FUNCTION pg_temp.cf_view_probe(q text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER AS $view_probe$
 DECLARE result jsonb;
 BEGIN EXECUTE q INTO result; RETURN jsonb_build_object('ok',true,'data',result);
 EXCEPTION WHEN OTHERS THEN RETURN jsonb_build_object('ok',false,'code',SQLSTATE); END $view_probe$;
 CREATE TEMP VIEW cf_invoker_clients WITH (security_barrier=true,security_invoker=true) AS
 SELECT id,trainer_id,first_name,last_name,CASE WHEN coachflow_private.my_pro() THEN color_label ELSE NULL END AS color_label
 FROM public.clients WHERE trainer_id=auth.uid() AND coachflow_private.can_client(id);
 CREATE TEMP VIEW cf_owner_clients WITH (security_barrier=true) AS
 SELECT id,trainer_id,first_name,last_name,CASE WHEN coachflow_private.my_pro() THEN color_label ELSE NULL END AS color_label
 FROM public.clients WHERE trainer_id=auth.uid() AND coachflow_private.can_client(id);
 GRANT SELECT,UPDATE ON cf_invoker_clients,cf_owner_clients TO authenticated;
 SET LOCAL ROLE authenticated;
 SELECT set_config('request.jwt.claim.sub',${quote(u.id)},true);
 INSERT INTO cf_view_results VALUES('invoker_select',pg_temp.cf_view_probe('SELECT jsonb_agg(to_jsonb(v)) FROM pg_temp.cf_invoker_clients v'));
 INSERT INTO cf_view_results VALUES('owner_pro_read',pg_temp.cf_view_probe('SELECT jsonb_agg(to_jsonb(v)) FROM pg_temp.cf_owner_clients v'));
 INSERT INTO cf_view_results VALUES('owner_color_write',pg_temp.cf_view_probe('UPDATE pg_temp.cf_owner_clients SET color_label=''rose'' RETURNING to_jsonb(cf_owner_clients)'));
 INSERT INTO cf_view_results VALUES('owner_standard_write',pg_temp.cf_view_probe('UPDATE pg_temp.cf_owner_clients SET first_name=''Only inside rollback'' WHERE id=(SELECT id FROM pg_temp.cf_owner_clients ORDER BY id LIMIT 1) RETURNING to_jsonb(cf_owner_clients)'));
 RESET ROLE;
 UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '15 days',trial_ends_at=clock_timestamp()-interval '1 second' WHERE trainer_id=${quote(u.id)}::uuid;
 SET LOCAL ROLE authenticated;
 SELECT public.get_my_entitlement();
 INSERT INTO cf_view_results VALUES('owner_free_read',pg_temp.cf_view_probe('SELECT jsonb_agg(to_jsonb(v)) FROM pg_temp.cf_owner_clients v'));
 SELECT label,result FROM pg_temp.cf_view_results;
 ROLLBACK;`);
 report.results=Object.fromEntries(rows.filter(r=>r.label).map(r=>[r.label,r.result]));
 const r=report.results;
 check(r.invoker_select?.ok===false&&r.invoker_select.code==='42501','security_invoker masked view preserves original color column denial, does not fix 403');
 check(r.owner_pro_read?.ok&&r.owner_pro_read.data.length===5&&r.owner_pro_read.data.every(c=>c.color_label==='olive'),'Owner-backed explicitly scoped temporary view can read authorized Pro colors');
 check(r.owner_color_write?.ok===false&&['0A000','428C9'].includes(r.owner_color_write.code),'CASE-masked view color is not writable by old Pro profile PATCH without extra trigger/API work');
 check(r.owner_standard_write?.ok,'Simple permitted profile field can update through temporary owner view');
 check(r.owner_free_read?.ok&&r.owner_free_read.data.length===3&&r.owner_free_read.data.every(c=>c.color_label===null),'Filtered Free view returns only accessible three, cannot provide old UI with five clients and locks');
 const after=sql(`SELECT (SELECT count(*) FROM public.clients WHERE trainer_id=${quote(u.id)}::uuid AND first_name='Only inside rollback')::int AS modified,(SELECT count(*) FROM public.trainer_client_access WHERE trainer_id=${quote(u.id)}::uuid)::int AS allocations,(SELECT trial_ends_at>clock_timestamp() FROM public.trainer_entitlements WHERE trainer_id=${quote(u.id)}::uuid) AS still_trial,to_regclass('public.cf_owner_clients') IS NULL AS no_public_view`)[0];
 check(after.modified===0&&after.allocations===0&&after.still_trial&&after.no_public_view,'Probe DDL, writes, expiry and allocations all rolled back; no public compatibility object added');
 report.status='PASS';
}catch(e){failure=e;report.status='FAIL';report.error=e.message;console.error(e.message);}
finally {
 try {const cleanupUsers=sql(`SELECT id FROM auth.users WHERE raw_user_meta_data->>'coachflow_trial_test_run'=${quote(tag)}`);for(const own of cleanupUsers){assertOwn(own,tag);must(await request(keys,'/auth/v1/admin/users/'+own.id,{method:'DELETE',admin:true}),'Clean own view fixture');}
  const counts=sql('SELECT (SELECT count(*) FROM auth.users)::int AS auth_users,(SELECT count(*) FROM public.clients)::int AS clients,(SELECT count(*) FROM public.trainer_entitlements)::int AS entitlements')[0];assert(Object.values(counts).every(n=>n===0));report.cleanup={status:'PASS',counts};
 }catch(e){failure??=e;report.cleanup={status:'FAIL',error:e.message};}
 mkdirSync('supabase/attestation/evidence/pro_trial_compatibility_20261014',{recursive:true});writeFileSync('supabase/attestation/evidence/pro_trial_compatibility_20261014/view-probe.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({status:report.status,assertions:report.checks.length,cleanup:report.cleanup}));
}
if(failure)process.exitCode=1;
