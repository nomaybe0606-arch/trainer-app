BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(31);

/* Disposable/local only. Every fixture and mutation is rolled back. */
INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES
  ('c1410000-0000-4000-8000-000000000001','rpc-a@coachflow.test','{}'::jsonb),
  ('c1410000-0000-4000-8000-000000000002','rpc-b@coachflow.test','{}'::jsonb);
INSERT INTO public.clients(id,trainer_id,first_name) VALUES
  ('c1410000-1000-4000-8000-000000000001','c1410000-0000-4000-8000-000000000001','RPC A'),
  ('c1410000-1000-4000-8000-000000000002','c1410000-0000-4000-8000-000000000002','RPC B');
INSERT INTO public.exercise_library(id,trainer_id,name,is_custom) VALUES
  ('c1410000-2000-4000-8000-000000000001','c1410000-0000-4000-8000-000000000001','RPC A custom',true),
  ('c1410000-2000-4000-8000-000000000002','c1410000-0000-4000-8000-000000000002','RPC B custom',true);
INSERT INTO public.workout_templates(id,trainer_id,name,category,is_global) VALUES
  ('c1410000-3000-4000-8000-000000000001','c1410000-0000-4000-8000-000000000001','RPC A template','trainer',false),
  ('c1410000-3000-4000-8000-000000000002','c1410000-0000-4000-8000-000000000002','RPC B template','trainer',false);
INSERT INTO public.workouts(id,client_id,trainer_id,name,status) VALUES
  ('c1410000-4000-4000-8000-000000000001','c1410000-1000-4000-8000-000000000001','c1410000-0000-4000-8000-000000000001','RPC A workout','draft'),
  ('c1410000-4000-4000-8000-000000000002','c1410000-1000-4000-8000-000000000002','c1410000-0000-4000-8000-000000000002','RPC B workout','draft');
INSERT INTO public.workout_exercises(id,workout_id,exercise_id,order_index,prescribed_sets,prescribed_reps) VALUES
  ('c1410000-5000-4000-8000-000000000001','c1410000-4000-4000-8000-000000000001','c1410000-2000-4000-8000-000000000001',0,2,8),
  ('c1410000-5000-4000-8000-000000000002','c1410000-4000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201',1,1,8),
  ('c1410000-5000-4000-8000-000000000003','c1410000-4000-4000-8000-000000000002','c1410000-2000-4000-8000-000000000002',0,2,8);
INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number,reps,completed) VALUES
  ('c1410000-6000-4000-8000-000000000001','c1410000-5000-4000-8000-000000000001',1,8,false),
  ('c1410000-6000-4000-8000-000000000002','c1410000-5000-4000-8000-000000000001',2,8,false),
  ('c1410000-6000-4000-8000-000000000003','c1410000-5000-4000-8000-000000000003',1,8,false),
  ('c1410000-6000-4000-8000-000000000004','c1410000-5000-4000-8000-000000000003',2,8,false);

INSERT INTO public.workout_exercise_groups(
  id,workout_id,rest_between_exercises_seconds,rest_between_rounds_seconds
) VALUES ('c1410000-7000-4000-8000-000000000001','c1410000-4000-4000-8000-000000000001',0,90);
INSERT INTO public.workout_exercise_group_slots(id,workout_id,group_id,position) VALUES
  ('c1410000-7100-4000-8000-000000000001','c1410000-4000-4000-8000-000000000001','c1410000-7000-4000-8000-000000000001',0),
  ('c1410000-7100-4000-8000-000000000002','c1410000-4000-4000-8000-000000000001','c1410000-7000-4000-8000-000000000001',1);
UPDATE public.workout_exercises SET group_slot_id=CASE id
  WHEN 'c1410000-5000-4000-8000-000000000001' THEN 'c1410000-7100-4000-8000-000000000001'::uuid
  ELSE 'c1410000-7100-4000-8000-000000000002'::uuid END
WHERE id IN ('c1410000-5000-4000-8000-000000000001','c1410000-5000-4000-8000-000000000002');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='c1410000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims='{"sub":"c1410000-0000-4000-8000-000000000002","role":"authenticated"}';

SELECT is(auth.uid(),'c1410000-0000-4000-8000-000000000002'::uuid,
  'Trainer B JWT context is active');
SELECT throws_ok($$SELECT public.save_workout_plan_atomic(NULL,NULL,
  'c1410000-1000-4000-8000-000000000001','foreign client',NULL,NULL,'[]'::jsonb,NULL)$$,
  '23514','Workout client is unavailable','save rejects Trainer A client UUID');
SELECT throws_ok($$SELECT public.save_workout_plan_atomic(NULL,
  'c1410000-3000-4000-8000-000000000001','c1410000-1000-4000-8000-000000000002',
  'foreign template',NULL,NULL,'[]'::jsonb,NULL)$$,
  '23514','Workout template is unavailable','save rejects Trainer A template UUID');
SELECT throws_ok($$SELECT public.save_workout_plan_atomic(NULL,NULL,
  'c1410000-1000-4000-8000-000000000002','foreign exercise',NULL,NULL,
  '[{"exercise_id":"c1410000-2000-4000-8000-000000000001","sets":1,"reps":8,"rest_seconds":60}]'::jsonb,NULL)$$,
  '23514','A workout exercise is unavailable','save rejects Trainer A custom exercise UUID');
SELECT throws_ok($$SELECT public.save_workout_plan_atomic(
  'c1410000-4000-4000-8000-000000000001',NULL,'c1410000-1000-4000-8000-000000000001',
  'foreign workout',NULL,NULL,'[]'::jsonb,NULL)$$,
  'P0001','Workout was not found or is unavailable','save rejects Trainer A workout UUID');
SELECT throws_ok($$SELECT public.save_workout_plan_atomic(
  'c1410000-4000-4000-8000-000000000002',NULL,'c1410000-1000-4000-8000-000000000002',
  'foreign physical row',NULL,NULL,
  '[{"workout_exercise_id":"c1410000-5000-4000-8000-000000000001","exercise_id":"22222222-2222-2222-2222-222222222201","sets":1,"reps":8,"rest_seconds":60}]'::jsonb,NULL)$$,
  '40001','Workout exercise list changed since it was loaded','save rejects Trainer A workout_exercise UUID');
SELECT throws_ok($$SELECT public.save_workout_plan_atomic(NULL,NULL,
  'c1410000-1000-4000-8000-000000000002','foreign group identities',NULL,NULL,
  '[{"exercise_id":"22222222-2222-2222-2222-222222222201","sets":1,"reps":8,"rest_seconds":60,"group_id":"c1410000-7000-4000-8000-000000000001","group_slot_id":"c1410000-7100-4000-8000-000000000001","group_order":0,"continuation_index":0,"round_offset":0,"group_rest_between_exercises_seconds":0,"group_rest_between_rounds_seconds":90},{"exercise_id":"22222222-2222-2222-2222-222222222202","sets":1,"reps":8,"rest_seconds":60,"group_id":"c1410000-7000-4000-8000-000000000001","group_slot_id":"c1410000-7100-4000-8000-000000000002","group_order":1,"continuation_index":0,"round_offset":0,"group_rest_between_exercises_seconds":0,"group_rest_between_rounds_seconds":90}]'::jsonb,NULL)$$,
  '23505',NULL,'save cannot reuse Trainer A group and slot identities');
SELECT throws_ok($$SELECT public.reschedule_workout_atomic(
  'c1410000-4000-4000-8000-000000000001','2099-04-01','10:00',true,NULL)$$,
  'P0001','Workout was not found or is unavailable','reschedule rejects Trainer A workout UUID');
SELECT throws_ok($$SELECT public.replace_remaining_workout_sets_atomic(
  'c1410000-5000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201',
  ARRAY['c1410000-5000-4000-8000-000000000001']::uuid[])$$,
  'P0001','Workout exercise was not found or is unavailable','replace rejects Trainer A source exercise UUID');
SELECT throws_ok($$SELECT public.replace_remaining_workout_sets_atomic(
  'c1410000-5000-4000-8000-000000000003','c1410000-2000-4000-8000-000000000001',
  ARRAY['c1410000-5000-4000-8000-000000000003']::uuid[])$$,
  '23514','Replacement exercise is unavailable','replace rejects Trainer A replacement exercise UUID');
SELECT throws_ok($$SELECT public.replace_remaining_workout_sets_atomic(
  'c1410000-5000-4000-8000-000000000003','22222222-2222-2222-2222-222222222201',
  ARRAY['c1410000-5000-4000-8000-000000000001']::uuid[])$$,
  '40001','Workout exercise order changed since it was loaded','replace rejects Trainer A ordered-row UUID');

SELECT is((SELECT count(*) FROM public.workouts WHERE id='c1410000-4000-4000-8000-000000000002'),1::bigint,
  'failed IDOR calls preserve Trainer B workout');
SELECT is((SELECT count(*) FROM public.workout_exercises WHERE workout_id='c1410000-4000-4000-8000-000000000002'),1::bigint,
  'failed IDOR calls preserve Trainer B exercise graph');
SELECT is((SELECT count(*) FROM public.workout_exercise_sets WHERE workout_exercise_id='c1410000-5000-4000-8000-000000000003'),2::bigint,
  'failed IDOR calls preserve Trainer B sets');

SET LOCAL ROLE anon;
SET LOCAL request.jwt.claim.sub='';
SET LOCAL request.jwt.claims='{"role":"anon"}';

SELECT throws_ok($$SELECT public.delete_trainer_account()$$,
  '42501',NULL,'anon cannot execute delete account RPC');
SELECT throws_ok($$SELECT public.is_admin()$$,
  '42501',NULL,'anon cannot execute administrator predicate');
SELECT throws_ok($$SELECT public.save_workout_plan_atomic(NULL,NULL,NULL,NULL,NULL,NULL,'[]'::jsonb,NULL)$$,
  '42501',NULL,'anon cannot call save aggregate RPC');
SELECT throws_ok($$SELECT public.reschedule_workout_atomic('c1410000-4000-4000-8000-000000000001',NULL,NULL,true,NULL)$$,
  '42501',NULL,'anon cannot call reschedule aggregate RPC');
SELECT throws_ok($$SELECT public.replace_remaining_workout_sets_atomic(
  'c1410000-5000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201',ARRAY[]::uuid[])$$,
  '42501',NULL,'anon cannot call replacement aggregate RPC');
SELECT throws_ok($$SELECT public.create_default_user_role()$$,
  '0A000','trigger functions can only be called as triggers','create_default_user_role is not directly invokable');
SELECT throws_ok($$SELECT public.create_trainer_profile_for_auth_user()$$,
  '0A000','trigger functions can only be called as triggers','create_trainer_profile_for_auth_user is not directly invokable');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='c1410000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims='{"sub":"c1410000-0000-4000-8000-000000000002","role":"authenticated"}';

SELECT throws_ok($$SELECT public.create_default_user_role()$$,
  '0A000','trigger functions can only be called as triggers','authenticated cannot directly invoke role trigger function');
SELECT throws_ok($$SELECT public.create_trainer_profile_for_auth_user()$$,
  '0A000','trigger functions can only be called as triggers','authenticated cannot directly invoke profile trigger function');
SELECT throws_ok($$SELECT public.save_workout_plan_atomic_m32_base(
  NULL,NULL,'c1410000-1000-4000-8000-000000000002','base',NULL,NULL,'[]'::jsonb,NULL)$$,
  '42501',NULL,'authenticated cannot execute M32 base save function');
SELECT throws_ok($$SELECT public.apply_workout_exercise_group_payload(
  'c1410000-4000-4000-8000-000000000002',NULL,'[]'::jsonb)$$,
  '42501',NULL,'authenticated cannot execute M33 group helper');

RESET ROLE;

SELECT is((SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid IN (
    'public.delete_trainer_account()'::regprocedure,
    'public.is_admin()'::regprocedure
  ) AND pg_catalog.has_function_privilege(
    'authenticated',procedure_row.oid,'EXECUTE'
  )),2::bigint,'Authenticated retains EXECUTE on both account and administrator RPCs');

SELECT is((SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid IN (
    'public.delete_trainer_account()'::regprocedure,
    'public.is_admin()'::regprocedure
  ) AND pg_catalog.has_function_privilege(
    'anon',procedure_row.oid,'EXECUTE'
  )),0::bigint,'Anon has no EXECUTE on account or administrator RPCs');

SELECT is((SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid IN (
    'public.delete_trainer_account()'::regprocedure,
    'public.is_admin()'::regprocedure
  ) AND EXISTS (
    SELECT 1 FROM pg_catalog.aclexplode(COALESCE(
      procedure_row.proacl,
      pg_catalog.acldefault('f',procedure_row.proowner)
    )) AS acl_entry
    WHERE acl_entry.grantee=0 AND acl_entry.privilege_type='EXECUTE'
  )),0::bigint,'PUBLIC has no EXECUTE on account or administrator RPCs');

SELECT is((SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid IN (
    'public.save_workout_plan_atomic_m32_base(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)'::regprocedure,
    'public.reschedule_workout_atomic_m32_base(uuid,date,time without time zone,boolean,text)'::regprocedure,
    'public.replace_remaining_workout_sets_atomic_m32_base(uuid,uuid,uuid[])'::regprocedure,
    'public.normalize_exercise_group_singletons()'::regprocedure,
    'public.assert_exercise_group_integrity()'::regprocedure,
    'public.enforce_exercise_group_integrity()'::regprocedure,
    'public.apply_workout_exercise_group_payload(uuid,uuid,jsonb)'::regprocedure,
    'public.validate_exercise_similarity_target()'::regprocedure
  ) AND (
    pg_catalog.has_function_privilege('anon',procedure_row.oid,'EXECUTE')
    OR pg_catalog.has_function_privilege('authenticated',procedure_row.oid,'EXECUTE')
    OR EXISTS (SELECT 1 FROM pg_catalog.aclexplode(COALESCE(
      procedure_row.proacl,pg_catalog.acldefault('f',procedure_row.proowner)
    )) acl_entry WHERE acl_entry.grantee=0 AND acl_entry.privilege_type='EXECUTE')
  )),0::bigint,'All M31-M33 internal/base/helper functions deny anon, authenticated, and PUBLIC');

SELECT is((SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid IN (
    'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)'::regprocedure,
    'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)'::regprocedure,
    'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'::regprocedure
  ) AND procedure_row.prosecdef
    AND procedure_row.proconfig=ARRAY['search_path=pg_catalog']::text[]
    AND pg_catalog.has_function_privilege('authenticated',procedure_row.oid,'EXECUTE')
    AND NOT pg_catalog.has_function_privilege('anon',procedure_row.oid,'EXECUTE')),
  3::bigint,'All three aggregate RPCs retain the intended hardened callable shape');

SELECT is((SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_namespace AS namespace_row ON namespace_row.oid=procedure_row.pronamespace
  WHERE namespace_row.nspname='public'
    AND procedure_row.prorettype <> 'trigger'::regtype
    AND pg_catalog.has_function_privilege('authenticated',procedure_row.oid,'EXECUTE')),
  ((CASE WHEN to_regprocedure('public.get_my_referrals(uuid)') IS NULL THEN 12 ELSE 14 END) +
    (CASE WHEN to_regprocedure('public.replace_workout_exercise_atomic(uuid,uuid,uuid,boolean,uuid[],uuid[],uuid[])') IS NULL THEN 0 ELSE 1 END))::bigint,
  'Only reviewed account, referral and atomic replacement RPCs are callable');

SELECT * FROM finish();
ROLLBACK;
