BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(73);

CREATE FUNCTION pg_temp.read_is_denied_or_empty(p_query text)
RETURNS boolean
LANGUAGE plpgsql
AS $helper$
DECLARE
  has_row boolean;
BEGIN
  EXECUTE 'SELECT EXISTS (' || p_query || ')' INTO has_row;
  RETURN NOT has_row;
EXCEPTION WHEN insufficient_privilege THEN
  RETURN true;
END
$helper$;

CREATE FUNCTION pg_temp.write_is_denied_or_empty(p_query text)
RETURNS boolean
LANGUAGE plpgsql
AS $helper$
DECLARE
  affected_rows bigint;
BEGIN
  EXECUTE p_query;
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  RETURN affected_rows = 0;
EXCEPTION WHEN insufficient_privilege THEN
  RETURN true;
END
$helper$;

GRANT EXECUTE ON FUNCTION pg_temp.read_is_denied_or_empty(text) TO anon;
GRANT EXECUTE ON FUNCTION pg_temp.write_is_denied_or_empty(text) TO anon;

/*
  Reproduce the current production auto-exposed table ACL inside this
  transaction so anon assertions exercise RLS rather than stopping at ACL.
  ROLLBACK restores the disposable project's stricter grants.
*/
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.trainer_profiles,
  public.clients,
  public.client_measurements,
  public.exercise_library,
  public.workout_templates,
  public.workout_template_exercises,
  public.workouts,
  public.workout_exercises,
  public.workout_exercise_sets,
  public.trainer_hidden_exercises
TO anon;

/*
  Permanent foundational tenant-isolation regression.

  Run only on a clean local or disposable database. Fixtures and mutations are
  rolled back. The suite complements the M29/M30/M33 qualification tests by
  exercising the complete parent -> child chain as Trainer A, Trainer B, and
  anon.
*/

INSERT INTO auth.users(id, email, raw_user_meta_data) VALUES
  ('c1400000-0000-4000-8000-000000000001','core-a@coachflow.test','{}'::jsonb),
  ('c1400000-0000-4000-8000-000000000002','core-b@coachflow.test','{}'::jsonb);

INSERT INTO public.clients(id, trainer_id, first_name) VALUES
  ('c1400000-1000-4000-8000-000000000001','c1400000-0000-4000-8000-000000000001','Core A'),
  ('c1400000-1000-4000-8000-000000000002','c1400000-0000-4000-8000-000000000002','Core B');

INSERT INTO public.exercise_library(id, trainer_id, name, is_custom) VALUES
  ('c1400000-2000-4000-8000-000000000001','c1400000-0000-4000-8000-000000000001','Core A custom',true),
  ('c1400000-2000-4000-8000-000000000002','c1400000-0000-4000-8000-000000000002','Core B custom',true);

INSERT INTO public.workout_templates(id, trainer_id, name, category, is_global) VALUES
  ('c1400000-3000-4000-8000-000000000001','c1400000-0000-4000-8000-000000000001','Core A template','trainer',false),
  ('c1400000-3000-4000-8000-000000000002','c1400000-0000-4000-8000-000000000002','Core B template','trainer',false);

INSERT INTO public.workout_template_exercises(
  id, template_id, exercise_id, order_index
) VALUES
  ('c1400000-3100-4000-8000-000000000001','c1400000-3000-4000-8000-000000000001','c1400000-2000-4000-8000-000000000001',0),
  ('c1400000-3100-4000-8000-000000000002','c1400000-3000-4000-8000-000000000002','c1400000-2000-4000-8000-000000000002',0);

INSERT INTO public.workouts(id, client_id, trainer_id, template_id, name) VALUES
  ('c1400000-4000-4000-8000-000000000001','c1400000-1000-4000-8000-000000000001','c1400000-0000-4000-8000-000000000001','c1400000-3000-4000-8000-000000000001','Core A workout'),
  ('c1400000-4000-4000-8000-000000000002','c1400000-1000-4000-8000-000000000002','c1400000-0000-4000-8000-000000000002','c1400000-3000-4000-8000-000000000002','Core B workout');

INSERT INTO public.workout_exercises(
  id, workout_id, exercise_id, order_index, prescribed_sets, prescribed_reps
) VALUES
  ('c1400000-5000-4000-8000-000000000001','c1400000-4000-4000-8000-000000000001','c1400000-2000-4000-8000-000000000001',0,1,8),
  ('c1400000-5000-4000-8000-000000000002','c1400000-4000-4000-8000-000000000002','c1400000-2000-4000-8000-000000000002',0,1,8);

INSERT INTO public.workout_exercise_sets(
  id, workout_exercise_id, set_number, weight, reps
) VALUES
  ('c1400000-6000-4000-8000-000000000001','c1400000-5000-4000-8000-000000000001',1,60,8),
  ('c1400000-6000-4000-8000-000000000002','c1400000-5000-4000-8000-000000000002',1,70,8);

INSERT INTO public.client_measurements(id, client_id, weight) VALUES
  ('c1400000-7000-4000-8000-000000000001','c1400000-1000-4000-8000-000000000001',80),
  ('c1400000-7000-4000-8000-000000000002','c1400000-1000-4000-8000-000000000002',90);

INSERT INTO public.trainer_hidden_exercises(trainer_id, exercise_id) VALUES
  ('c1400000-0000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201'),
  ('c1400000-0000-4000-8000-000000000002','22222222-2222-2222-2222-222222222202');

INSERT INTO public.feedback(id, user_id, type, message) VALUES
  ('c1400000-8000-4000-8000-000000000001','c1400000-0000-4000-8000-000000000001','bug','Core A feedback'),
  ('c1400000-8000-4000-8000-000000000002','c1400000-0000-4000-8000-000000000002','idea','Core B feedback');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1400000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1400000-0000-4000-8000-000000000001","role":"authenticated"}';

SELECT is(auth.uid(),'c1400000-0000-4000-8000-000000000001'::uuid,
  'Trainer A JWT context is active');
SELECT is((SELECT count(*) FROM public.trainer_profiles WHERE id='c1400000-0000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own profile');
SELECT is((SELECT count(*) FROM public.clients WHERE id='c1400000-1000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own client');
SELECT is((SELECT count(*) FROM public.client_measurements WHERE id='c1400000-7000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own client measurement');
SELECT is((SELECT count(*) FROM public.workouts WHERE id='c1400000-4000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own workout');
SELECT is((SELECT count(*) FROM public.workout_exercises WHERE id='c1400000-5000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own workout exercise');
SELECT is((SELECT count(*) FROM public.workout_exercise_sets WHERE id='c1400000-6000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own workout set');
SELECT is((SELECT count(*) FROM public.exercise_library WHERE id='c1400000-2000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own custom exercise');
SELECT is((SELECT count(*) FROM public.workout_templates WHERE id='c1400000-3000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own template');
SELECT is((SELECT count(*) FROM public.workout_template_exercises WHERE id='c1400000-3100-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own template exercise');
SELECT is((SELECT count(*) FROM public.trainer_hidden_exercises WHERE trainer_id='c1400000-0000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own hidden exercise');
SELECT is((SELECT count(*) FROM public.feedback WHERE id='c1400000-8000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own feedback');
SELECT is((SELECT count(*) FROM public.user_roles WHERE user_id='c1400000-0000-4000-8000-000000000001'),1::bigint,
  'Trainer A reads own server-side role');
SELECT is((SELECT count(*) FROM public.exercise_library WHERE id='22222222-2222-2222-2222-222222222201'),1::bigint,
  'Trainer A reads canonical exercise content');
SELECT is((SELECT count(*) FROM public.workout_templates WHERE id='11111111-1111-1111-1111-111111111101'),1::bigint,
  'Trainer A reads canonical template content');

SET LOCAL request.jwt.claim.sub = 'c1400000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims = '{"sub":"c1400000-0000-4000-8000-000000000002","role":"authenticated"}';

SELECT is(auth.uid(),'c1400000-0000-4000-8000-000000000002'::uuid,
  'Trainer B JWT context is active');
SELECT is((SELECT count(*) FROM public.trainer_profiles WHERE id='c1400000-0000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A profile');
SELECT is((SELECT count(*) FROM public.clients WHERE id='c1400000-1000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A client');
SELECT is((SELECT count(*) FROM public.client_measurements WHERE id='c1400000-7000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A measurement by UUID');
SELECT is((SELECT count(*) FROM public.workouts WHERE id='c1400000-4000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A workout by UUID');
SELECT is((SELECT count(*) FROM public.workout_exercises WHERE id='c1400000-5000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A workout exercise by UUID');
SELECT is((SELECT count(*) FROM public.workout_exercise_sets WHERE id='c1400000-6000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A set by UUID');
SELECT is((SELECT count(*) FROM public.exercise_library WHERE id='c1400000-2000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A custom exercise');
SELECT is((SELECT count(*) FROM public.workout_templates WHERE id='c1400000-3000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A private template');
SELECT is((SELECT count(*) FROM public.workout_template_exercises WHERE id='c1400000-3100-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A template child');
SELECT is((SELECT count(*) FROM public.trainer_hidden_exercises WHERE trainer_id='c1400000-0000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A hidden rows');
SELECT is((SELECT count(*) FROM public.feedback WHERE id='c1400000-8000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A feedback');
SELECT is((SELECT count(*) FROM public.user_roles WHERE user_id='c1400000-0000-4000-8000-000000000001'),0::bigint,
  'Trainer B cannot read Trainer A role');

SELECT throws_ok($$INSERT INTO public.clients(id,trainer_id,first_name) VALUES
  ('c1400000-1000-4000-8000-000000000003','c1400000-0000-4000-8000-000000000001','Forged')$$,
  '42501',NULL,'Trainer B cannot create a client owned by Trainer A');
SELECT throws_ok($$INSERT INTO public.client_measurements(id,client_id,weight) VALUES
  ('c1400000-7000-4000-8000-000000000003','c1400000-1000-4000-8000-000000000001',1)$$,
  '42501',NULL,'Trainer B cannot attach a measurement to Trainer A client');
SELECT throws_ok($$INSERT INTO public.workouts(id,client_id,trainer_id,name) VALUES
  ('c1400000-4000-4000-8000-000000000003','c1400000-1000-4000-8000-000000000001','c1400000-0000-4000-8000-000000000002','Foreign parent')$$,
  '42501',NULL,'Trainer B cannot attach a workout to Trainer A client');
SELECT throws_ok($$INSERT INTO public.workout_exercises(id,workout_id,exercise_id,order_index) VALUES
  ('c1400000-5000-4000-8000-000000000003','c1400000-4000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201',1)$$,
  '42501',NULL,'Trainer B cannot attach an exercise to Trainer A workout');
SELECT throws_ok($$INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number) VALUES
  ('c1400000-6000-4000-8000-000000000003','c1400000-5000-4000-8000-000000000001',2)$$,
  '42501',NULL,'Trainer B cannot attach a set to Trainer A exercise');

SELECT results_eq($$WITH changed AS (UPDATE public.trainer_profiles SET city='forged' WHERE id='c1400000-0000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM changed$$,ARRAY[0::bigint],
  'Trainer B cannot update Trainer A profile');
SELECT results_eq($$WITH changed AS (UPDATE public.clients SET notes='forged' WHERE id='c1400000-1000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM changed$$,ARRAY[0::bigint],
  'Trainer B cannot update Trainer A client');
SELECT results_eq($$WITH changed AS (UPDATE public.client_measurements SET weight=1 WHERE id='c1400000-7000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM changed$$,ARRAY[0::bigint],
  'Trainer B cannot update Trainer A measurement');
SELECT results_eq($$WITH changed AS (UPDATE public.workouts SET name='forged' WHERE id='c1400000-4000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM changed$$,ARRAY[0::bigint],
  'Trainer B cannot update Trainer A workout');
SELECT results_eq($$WITH changed AS (UPDATE public.workout_exercises SET notes='forged' WHERE id='c1400000-5000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM changed$$,ARRAY[0::bigint],
  'Trainer B cannot update Trainer A workout exercise');
SELECT results_eq($$WITH changed AS (UPDATE public.workout_exercise_sets SET reps=1 WHERE id='c1400000-6000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM changed$$,ARRAY[0::bigint],
  'Trainer B cannot update Trainer A set');

SELECT results_eq($$WITH deleted AS (DELETE FROM public.trainer_profiles WHERE id='c1400000-0000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM deleted$$,ARRAY[0::bigint],
  'Trainer B cannot delete Trainer A profile');
SELECT results_eq($$WITH deleted AS (DELETE FROM public.clients WHERE id='c1400000-1000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM deleted$$,ARRAY[0::bigint],
  'Trainer B cannot delete Trainer A client');
SELECT results_eq($$WITH deleted AS (DELETE FROM public.client_measurements WHERE id='c1400000-7000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM deleted$$,ARRAY[0::bigint],
  'Trainer B cannot delete Trainer A measurement');
SELECT results_eq($$WITH deleted AS (DELETE FROM public.workouts WHERE id='c1400000-4000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM deleted$$,ARRAY[0::bigint],
  'Trainer B cannot delete Trainer A workout');
SELECT results_eq($$WITH deleted AS (DELETE FROM public.workout_exercises WHERE id='c1400000-5000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM deleted$$,ARRAY[0::bigint],
  'Trainer B cannot delete Trainer A workout exercise');
SELECT results_eq($$WITH deleted AS (DELETE FROM public.workout_exercise_sets WHERE id='c1400000-6000-4000-8000-000000000001' RETURNING 1) SELECT count(*)::bigint FROM deleted$$,ARRAY[0::bigint],
  'Trainer B cannot delete Trainer A set');

SELECT throws_ok($$UPDATE public.clients SET trainer_id='c1400000-0000-4000-8000-000000000001' WHERE id='c1400000-1000-4000-8000-000000000002'$$,
  '42501',NULL,'Trainer B cannot reassign own client to Trainer A');
SELECT throws_ok($$UPDATE public.client_measurements SET client_id='c1400000-1000-4000-8000-000000000001' WHERE id='c1400000-7000-4000-8000-000000000002'$$,
  '42501',NULL,'Trainer B cannot reattach own measurement to Trainer A client');
SELECT throws_ok($$UPDATE public.workouts SET client_id='c1400000-1000-4000-8000-000000000001' WHERE id='c1400000-4000-4000-8000-000000000002'$$,
  '42501',NULL,'Trainer B cannot reattach own workout to Trainer A client');
SELECT throws_ok($$UPDATE public.workout_exercises SET workout_id='c1400000-4000-4000-8000-000000000001' WHERE id='c1400000-5000-4000-8000-000000000002'$$,
  '42501',NULL,'Trainer B cannot reattach own exercise to Trainer A workout');
SELECT throws_ok($$UPDATE public.workout_exercise_sets SET workout_exercise_id='c1400000-5000-4000-8000-000000000001' WHERE id='c1400000-6000-4000-8000-000000000002'$$,
  '42501',NULL,'Trainer B cannot reattach own set to Trainer A exercise');

SELECT is((SELECT count(*) FROM public.exercise_library WHERE id='22222222-2222-2222-2222-222222222201'),1::bigint,
  'Trainer B retains intended read-only canonical exercise access');
SELECT is((SELECT count(*) FROM public.workout_templates WHERE id='11111111-1111-1111-1111-111111111101'),1::bigint,
  'Trainer B retains intended read-only canonical template access');

SET LOCAL ROLE anon;
SET LOCAL request.jwt.claim.sub = '';
SET LOCAL request.jwt.claims = '{"role":"anon"}';

SELECT is(auth.uid(),NULL::uuid,'Anon has no authenticated user id');
SELECT ok(pg_temp.read_is_denied_or_empty($$SELECT 1 FROM public.trainer_profiles WHERE id IN ('c1400000-0000-4000-8000-000000000001','c1400000-0000-4000-8000-000000000002')$$),
  'Anon cannot read trainer profiles');
SELECT ok(pg_temp.read_is_denied_or_empty($$SELECT 1 FROM public.clients WHERE id IN ('c1400000-1000-4000-8000-000000000001','c1400000-1000-4000-8000-000000000002')$$),
  'Anon cannot read clients');
SELECT ok(pg_temp.read_is_denied_or_empty($$SELECT 1 FROM public.client_measurements WHERE id IN ('c1400000-7000-4000-8000-000000000001','c1400000-7000-4000-8000-000000000002')$$),
  'Anon cannot read measurements');
SELECT ok(pg_temp.read_is_denied_or_empty($$SELECT 1 FROM public.workouts WHERE id IN ('c1400000-4000-4000-8000-000000000001','c1400000-4000-4000-8000-000000000002')$$),
  'Anon cannot read workouts');
SELECT ok(pg_temp.read_is_denied_or_empty($$SELECT 1 FROM public.workout_exercises WHERE id IN ('c1400000-5000-4000-8000-000000000001','c1400000-5000-4000-8000-000000000002')$$),
  'Anon cannot read workout exercises');
SELECT ok(pg_temp.read_is_denied_or_empty($$SELECT 1 FROM public.workout_exercise_sets WHERE id IN ('c1400000-6000-4000-8000-000000000001','c1400000-6000-4000-8000-000000000002')$$),
  'Anon cannot read workout sets');
SELECT ok(pg_temp.read_is_denied_or_empty($$SELECT 1 FROM public.exercise_library WHERE id IN ('c1400000-2000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201')$$),
  'Anon cannot read custom or canonical exercises');
SELECT ok(pg_temp.read_is_denied_or_empty($$SELECT 1 FROM public.workout_templates WHERE id IN ('c1400000-3000-4000-8000-000000000001','11111111-1111-1111-1111-111111111101')$$),
  'Anon cannot read private or canonical templates');

SELECT throws_ok($$INSERT INTO public.clients(id,trainer_id,first_name) VALUES
  ('c1400000-1000-4000-8000-000000000004','c1400000-0000-4000-8000-000000000001','Anon')$$,
  '42501',NULL,'Anon cannot insert clients');
SELECT throws_ok($$INSERT INTO public.client_measurements(id,client_id,weight) VALUES
  ('c1400000-7000-4000-8000-000000000004','c1400000-1000-4000-8000-000000000001',1)$$,
  '42501',NULL,'Anon cannot insert measurements');
SELECT throws_ok($$INSERT INTO public.workouts(id,client_id,trainer_id,name) VALUES
  ('c1400000-4000-4000-8000-000000000004','c1400000-1000-4000-8000-000000000001','c1400000-0000-4000-8000-000000000001','Anon')$$,
  '42501',NULL,'Anon cannot insert workouts');
SELECT throws_ok($$INSERT INTO public.workout_exercises(id,workout_id,exercise_id,order_index) VALUES
  ('c1400000-5000-4000-8000-000000000004','c1400000-4000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201',1)$$,
  '42501',NULL,'Anon cannot insert workout exercises');
SELECT throws_ok($$INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number) VALUES
  ('c1400000-6000-4000-8000-000000000004','c1400000-5000-4000-8000-000000000001',2)$$,
  '42501',NULL,'Anon cannot insert workout sets');

SELECT ok(pg_temp.write_is_denied_or_empty($$UPDATE public.clients SET notes='anon' WHERE id='c1400000-1000-4000-8000-000000000001'$$),
  'Anon cannot update clients');
SELECT ok(pg_temp.write_is_denied_or_empty($$UPDATE public.workout_exercise_sets SET reps=1 WHERE id='c1400000-6000-4000-8000-000000000001'$$),
  'Anon cannot update workout sets');
SELECT ok(pg_temp.write_is_denied_or_empty($$DELETE FROM public.clients WHERE id='c1400000-1000-4000-8000-000000000001'$$),
  'Anon cannot delete clients');
SELECT ok(pg_temp.write_is_denied_or_empty($$DELETE FROM public.workout_exercise_sets WHERE id='c1400000-6000-4000-8000-000000000001'$$),
  'Anon cannot delete workout sets');
SELECT throws_ok($$SELECT * FROM public.user_roles LIMIT 1$$,
  '42501',NULL,'Anon lacks direct SELECT privilege on user roles');
SELECT throws_ok($$SELECT * FROM public.feedback LIMIT 1$$,
  '42501',NULL,'Anon lacks direct SELECT privilege on feedback');

RESET ROLE;

SELECT is((SELECT count(*) FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace_row ON namespace_row.oid=relation.relnamespace
  WHERE namespace_row.nspname='public'
    AND relation.relname IN (
      'trainer_profiles','clients','exercise_library','workout_templates',
      'workout_template_exercises','workouts','workout_exercises',
      'workout_exercise_sets','client_measurements','trainer_hidden_exercises',
      'user_roles','feedback','workout_exercise_groups',
      'workout_exercise_group_slots','workout_template_exercise_groups'
    ) AND relation.relrowsecurity),15::bigint,
  'All fifteen application tables retain RLS');

SELECT * FROM finish();
ROLLBACK;
