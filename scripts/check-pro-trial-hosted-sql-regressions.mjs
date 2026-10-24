import {readFileSync} from 'node:fs';import {identityGate,sql,save,TARGET} from './pro-trial-hosted-tools.mjs';
identityGate();const results=[];
for(const [file,plan] of [['transactional_workout_mutations.test.sql',29],['exercise_groups.test.sql',20],['rpc_idor_matrix.test.sql',31],['rls_global_content.test.sql',75]]){
 let source=readFileSync('supabase/tests/database/'+file,'utf8');
 if(!source.trimStart().startsWith('BEGIN;')||!/ROLLBACK;\s*$/.test(source)||/^\s*COMMIT\s*;/mi.test(source))throw new Error('Suite is not rollback-only: '+file);
 const gate=`BEGIN; LOCK TABLE auth.users IN SHARE ROW EXCLUSIVE MODE; DO $$ BEGIN IF EXISTS(SELECT 1 FROM auth.users) OR EXISTS(SELECT 1 FROM public.clients) OR EXISTS(SELECT 1 FROM public.workouts) THEN RAISE EXCEPTION 'Hosted suite requires empty test user data'; END IF; END $$;`;
 source=source.replace('BEGIN;',()=>gate);
 if(file!=='transactional_workout_mutations.test.sql'){
  source=source.replace('SET LOCAL search_path = public, extensions;',()=>`SET LOCAL search_path = public, extensions; CREATE TEMP TABLE cf_trial_tap(result text); GRANT INSERT,SELECT ON cf_trial_tap TO authenticated,anon;
CREATE FUNCTION pg_temp.cf_results_or_acl_deny(q text,expected anyarray,d text) RETURNS SETOF text LANGUAGE plpgsql SECURITY INVOKER AS $cf_tap$
BEGIN
 RETURN QUERY SELECT extensions.results_eq(q,expected,d);
EXCEPTION WHEN insufficient_privilege THEN
 IF current_user='anon' AND to_jsonb(expected)='[0]'::jsonb THEN RETURN QUERY SELECT extensions.pass(d||' (denied by table ACL)'); ELSE RAISE; END IF;
END $cf_tap$;`);
  source=source.replace(/^SELECT results_eq\(/gm,'SELECT pg_temp.cf_results_or_acl_deny(');
  source=source.replace(/^(SELECT\s+(?:is|lives_ok|throws_ok|results_eq|pg_temp\.cf_results_or_acl_deny|plan)\s*\(|SELECT\s+\*\s+FROM\s+finish\s*\()/gm,m=>'INSERT INTO cf_trial_tap(result)\n'+m);
  source=source.replace(/ROLLBACK;\s*$/, 'SELECT result AS tap_result FROM cf_trial_tap;\nROLLBACK;');
 }
 const rows=sql(source);const lines=rows.map(r=>r.tap_result).filter(v=>typeof v==='string');
 const count=lines.filter(v=>/^(?:ok|not ok) \d+/.test(v)).length,failed=lines.filter(v=>/^not ok|Looks like (?:you failed|you planned)/.test(v));
 const result={file,expected:plan,captured:count,failed,status:count===plan&&failed.length===0?'PASS':'UNVERIFIED'};results.push(result);console.log(JSON.stringify(result));
}
save('hosted-pgtap.json',{target:TARGET,results,rollback_only:true,anonymous_negative_assertions_accept_acl_42501_without_granting_privileges:true,checked_at:new Date().toISOString()});
if(results.some(r=>r.status!=='PASS'))process.exitCode=1;
