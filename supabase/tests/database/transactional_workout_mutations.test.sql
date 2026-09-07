BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

CREATE TEMP TABLE m32_tap_results (
  ordinal bigint GENERATED ALWAYS AS IDENTITY,
  result text NOT NULL
);

/* Assertions run under authenticated; these grants affect temp objects only. */
GRANT INSERT, SELECT ON TABLE m32_tap_results TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE m32_tap_results_ordinal_seq
  TO authenticated;

INSERT INTO m32_tap_results(result)
SELECT plan(29);

/* Disposable/local only. All fixtures and test-only triggers roll back. */
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('c1320000-0000-4000-8000-000000000001', 'm32-a@coachflow.test', '{}'::jsonb),
  ('c1320000-0000-4000-8000-000000000002', 'm32-b@coachflow.test', '{}'::jsonb);

INSERT INTO public.clients (id, trainer_id, first_name)
VALUES
  ('c1320000-1000-4000-8000-000000000001', 'c1320000-0000-4000-8000-000000000001', 'M32 A'),
  ('c1320000-1000-4000-8000-000000000002', 'c1320000-0000-4000-8000-000000000002', 'M32 B');

INSERT INTO public.exercise_library (id, trainer_id, name, is_custom)
VALUES
  ('c1320000-2000-4000-8000-000000000001', 'c1320000-0000-4000-8000-000000000001', 'M32 A custom', true),
  ('c1320000-2000-4000-8000-000000000002', 'c1320000-0000-4000-8000-000000000002', 'M32 B custom', true);

CREATE FUNCTION pg_temp.m32_failpoint()
RETURNS trigger LANGUAGE plpgsql AS $failpoint$
BEGIN
  IF current_setting('m32.failpoint', true) = TG_ARGV[0] THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'M32 injected failure: ' || TG_ARGV[0];
  END IF;
  RETURN NEW;
END
$failpoint$;

CREATE TRIGGER m32_fail_save_after_exercise
AFTER INSERT ON public.workout_exercises
FOR EACH ROW EXECUTE FUNCTION pg_temp.m32_failpoint('save_after_exercise');

CREATE TRIGGER m32_fail_merge_after_move
AFTER UPDATE OF workout_id ON public.workout_exercises
FOR EACH ROW EXECUTE FUNCTION pg_temp.m32_failpoint('merge_after_move');

CREATE TRIGGER m32_fail_replace_after_move
AFTER UPDATE OF workout_exercise_id ON public.workout_exercise_sets
FOR EACH ROW EXECUTE FUNCTION pg_temp.m32_failpoint('replace_after_move');

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1320000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1320000-0000-4000-8000-000000000001","role":"authenticated"}';

INSERT INTO m32_tap_results(result)
SELECT lives_ok($sql$
  SELECT public.save_workout_plan_atomic(
    NULL, NULL, 'c1320000-1000-4000-8000-000000000001', 'M32 create',
    '2099-02-01', '10:00',
    '[{"exercise_id":"22222222-2222-2222-2222-222222222201","sets":3,"reps":8,"rpe":7,"rest_seconds":90,"weight":40},{"exercise_id":"22222222-2222-2222-2222-222222222202","sets":2,"reps":10,"rpe":null,"rest_seconds":60,"weight":20}]'::jsonb,
    NULL
  )
$sql$, 'save creates an aggregate');

INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workouts WHERE name = 'M32 create'), 1::bigint,
  'save creates exactly one workout');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercises we JOIN public.workouts w ON w.id=we.workout_id WHERE w.name='M32 create'), 2::bigint,
  'save creates both exercises');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_sets ws JOIN public.workout_exercises we ON we.id=ws.workout_exercise_id JOIN public.workouts w ON w.id=we.workout_id WHERE w.name='M32 create'), 5::bigint,
  'save creates every set');

INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$
  SELECT public.save_workout_plan_atomic(NULL,NULL,'c1320000-1000-4000-8000-000000000002','foreign',NULL,NULL,'[]'::jsonb,NULL)
$sql$, '23514', 'Workout client is unavailable', 'save rejects foreign client');
INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$
  SELECT public.save_workout_plan_atomic(NULL,NULL,'c1320000-1000-4000-8000-000000000001','foreign exercise',NULL,NULL,
    '[{"exercise_id":"c1320000-2000-4000-8000-000000000002","sets":1,"reps":1,"rest_seconds":1}]'::jsonb,NULL)
$sql$, '23514', 'A workout exercise is unavailable', 'save rejects foreign custom exercise');

CREATE TEMP TABLE m32_snapshot(kind text PRIMARY KEY, value text);
INSERT INTO m32_snapshot VALUES ('save_count', (
  SELECT format('%s/%s/%s', count(DISTINCT w.id), count(DISTINCT we.id), count(DISTINCT ws.id))
  FROM public.workouts w LEFT JOIN public.workout_exercises we ON we.workout_id=w.id
  LEFT JOIN public.workout_exercise_sets ws ON ws.workout_exercise_id=we.id
  WHERE w.name LIKE 'M32%'));
SELECT set_config('m32.failpoint','save_after_exercise',true);
INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$
  SELECT public.save_workout_plan_atomic(NULL,NULL,'c1320000-1000-4000-8000-000000000001','M32 failed save',NULL,NULL,
    '[{"exercise_id":"22222222-2222-2222-2222-222222222201","sets":2,"reps":8,"rest_seconds":90}]'::jsonb,NULL)
$sql$, 'P0001', 'M32 injected failure: save_after_exercise', 'injected save failure fires after child insert');
SELECT set_config('m32.failpoint','',true);
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workouts WHERE name='M32 failed save'), 0::bigint,
  'failed save rolls back parent');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT format('%s/%s/%s', count(DISTINCT w.id), count(DISTINCT we.id), count(DISTINCT ws.id))
  FROM public.workouts w LEFT JOIN public.workout_exercises we ON we.workout_id=w.id
  LEFT JOIN public.workout_exercise_sets ws ON ws.workout_exercise_id=we.id
  WHERE w.name LIKE 'M32%'), (SELECT value FROM m32_snapshot WHERE kind='save_count'),
  'failed save leaves aggregate counts unchanged');

RESET ROLE;
INSERT INTO public.workouts(id,client_id,trainer_id,name,status,scheduled_date,scheduled_time)
VALUES
 ('c1320000-3000-4000-8000-000000000001','c1320000-1000-4000-8000-000000000001','c1320000-0000-4000-8000-000000000001','merge source','draft',NULL,NULL),
 ('c1320000-3000-4000-8000-000000000002','c1320000-1000-4000-8000-000000000001','c1320000-0000-4000-8000-000000000001','merge target','draft','2099-02-02','11:00'),
 ('c1320000-3000-4000-8000-000000000003','c1320000-1000-4000-8000-000000000001','c1320000-0000-4000-8000-000000000001','guard source','draft',NULL,NULL),
 ('c1320000-3000-4000-8000-000000000004','c1320000-1000-4000-8000-000000000001','c1320000-0000-4000-8000-000000000001','guard target','draft','2099-02-03','12:00');
INSERT INTO public.workout_exercises(id,workout_id,exercise_id,order_index,prescribed_sets)
VALUES
 ('c1320000-4000-4000-8000-000000000001','c1320000-3000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201',0,2),
 ('c1320000-4000-4000-8000-000000000003','c1320000-3000-4000-8000-000000000003','22222222-2222-2222-2222-222222222201',0,1),
 ('c1320000-4000-4000-8000-000000000004','c1320000-3000-4000-8000-000000000004','22222222-2222-2222-2222-222222222202',0,1);
INSERT INTO public.workout_exercise_sets(workout_exercise_id,set_number,reps)
VALUES ('c1320000-4000-4000-8000-000000000001',1,8),('c1320000-4000-4000-8000-000000000001',2,8);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1320000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1320000-0000-4000-8000-000000000001","role":"authenticated"}';

INSERT INTO m32_tap_results(result)
SELECT lives_ok($sql$SELECT public.reschedule_workout_atomic('c1320000-3000-4000-8000-000000000001','2099-02-02','11:00',true,'merged')$sql$,
  'reschedule merges populated source into empty target');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workouts WHERE id='c1320000-3000-4000-8000-000000000001'),0::bigint,
  'merge deletes source');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercises WHERE workout_id='c1320000-3000-4000-8000-000000000002'),1::bigint,
  'merge moves exercises');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_sets WHERE workout_exercise_id='c1320000-4000-4000-8000-000000000001'),2::bigint,
  'merge preserves sets');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT name FROM public.workouts WHERE id='c1320000-3000-4000-8000-000000000002'),'merged',
  'merge transfers requested metadata');

INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$SELECT public.reschedule_workout_atomic('c1320000-3000-4000-8000-000000000003','2099-02-03','12:00',true,NULL)$sql$,
  '23505','A populated workout already occupies this schedule slot','merge rejects two populated workouts');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercises WHERE workout_id IN ('c1320000-3000-4000-8000-000000000003','c1320000-3000-4000-8000-000000000004')),2::bigint,
  'guard rejection leaves both populated graphs');

RESET ROLE;
INSERT INTO public.workouts(id,client_id,trainer_id,name,status,scheduled_date,scheduled_time)
VALUES
 ('c1320000-3000-4000-8000-000000000005','c1320000-1000-4000-8000-000000000001','c1320000-0000-4000-8000-000000000001','fail source','draft',NULL,NULL),
 ('c1320000-3000-4000-8000-000000000006','c1320000-1000-4000-8000-000000000001','c1320000-0000-4000-8000-000000000001','fail target','draft','2099-02-04','13:00');
INSERT INTO public.workout_exercises(id,workout_id,exercise_id,order_index)
VALUES ('c1320000-4000-4000-8000-000000000005','c1320000-3000-4000-8000-000000000005','22222222-2222-2222-2222-222222222201',0);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1320000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1320000-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT set_config('m32.failpoint','merge_after_move',true);
INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$SELECT public.reschedule_workout_atomic('c1320000-3000-4000-8000-000000000005','2099-02-04','13:00',true,'should rollback')$sql$,
  'P0001','M32 injected failure: merge_after_move','injected merge failure fires after logical move');
SELECT set_config('m32.failpoint','',true);
INSERT INTO m32_tap_results(result)
SELECT is((SELECT workout_id FROM public.workout_exercises WHERE id='c1320000-4000-4000-8000-000000000005'),'c1320000-3000-4000-8000-000000000005'::uuid,
  'failed merge restores source child');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workouts WHERE id IN ('c1320000-3000-4000-8000-000000000005','c1320000-3000-4000-8000-000000000006')),2::bigint,
  'failed merge preserves both parents');

RESET ROLE;
INSERT INTO public.workouts(id,client_id,trainer_id,name,status)
VALUES ('c1320000-3000-4000-8000-000000000007','c1320000-1000-4000-8000-000000000001','c1320000-0000-4000-8000-000000000001','replace','draft');
INSERT INTO public.workout_exercises(id,workout_id,exercise_id,order_index,prescribed_sets)
VALUES
 ('c1320000-4000-4000-8000-000000000007','c1320000-3000-4000-8000-000000000007','22222222-2222-2222-2222-222222222201',0,3),
 ('c1320000-4000-4000-8000-000000000008','c1320000-3000-4000-8000-000000000007','22222222-2222-2222-2222-222222222202',1,1);
INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number,reps,completed)
VALUES
 ('c1320000-5000-4000-8000-000000000001','c1320000-4000-4000-8000-000000000007',1,8,true),
 ('c1320000-5000-4000-8000-000000000002','c1320000-4000-4000-8000-000000000007',2,8,false),
 ('c1320000-5000-4000-8000-000000000003','c1320000-4000-4000-8000-000000000007',3,8,false);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1320000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1320000-0000-4000-8000-000000000001","role":"authenticated"}';
INSERT INTO m32_tap_results(result)
SELECT lives_ok($sql$SELECT public.replace_remaining_workout_sets_atomic('c1320000-4000-4000-8000-000000000007','22222222-2222-2222-2222-222222222202',ARRAY['c1320000-4000-4000-8000-000000000007','c1320000-4000-4000-8000-000000000008']::uuid[])$sql$,
  'replace remaining sets succeeds');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_sets WHERE workout_exercise_id='c1320000-4000-4000-8000-000000000007'),1::bigint,
  'replace preserves completed source set');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_sets ws JOIN public.workout_exercises we ON we.id=ws.workout_exercise_id WHERE we.workout_id='c1320000-3000-4000-8000-000000000007' AND we.is_substitution),2::bigint,
  'replace moves both remaining sets');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT string_agg(order_index::text,',' ORDER BY order_index) FROM public.workout_exercises WHERE workout_id='c1320000-3000-4000-8000-000000000007'),'0,1,2',
  'replace produces contiguous order');
INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$SELECT public.replace_remaining_workout_sets_atomic('c1320000-4000-4000-8000-000000000007','22222222-2222-2222-2222-222222222202',ARRAY(SELECT id FROM public.workout_exercises WHERE workout_id='c1320000-3000-4000-8000-000000000007' ORDER BY order_index))$sql$,
  'P0001','There are no remaining sets to replace','replace retry is a safe domain error');

RESET ROLE;
INSERT INTO public.workouts(id,client_id,trainer_id,name,status)
VALUES ('c1320000-3000-4000-8000-000000000009','c1320000-1000-4000-8000-000000000001','c1320000-0000-4000-8000-000000000001','replace fail','draft');
INSERT INTO public.workout_exercises(id,workout_id,exercise_id,order_index,prescribed_sets)
VALUES ('c1320000-4000-4000-8000-000000000009','c1320000-3000-4000-8000-000000000009','22222222-2222-2222-2222-222222222201',0,2);
INSERT INTO public.workout_exercise_sets(id,workout_exercise_id,set_number,completed)
VALUES
 ('c1320000-5000-4000-8000-000000000009','c1320000-4000-4000-8000-000000000009',1,false),
 ('c1320000-5000-4000-8000-000000000010','c1320000-4000-4000-8000-000000000009',2,false);
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1320000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1320000-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT set_config('m32.failpoint','replace_after_move',true);
INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$SELECT public.replace_remaining_workout_sets_atomic('c1320000-4000-4000-8000-000000000009','22222222-2222-2222-2222-222222222202',ARRAY['c1320000-4000-4000-8000-000000000009']::uuid[])$sql$,
  'P0001','M32 injected failure: replace_after_move','injected replace failure fires after set move');
SELECT set_config('m32.failpoint','',true);
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercises WHERE workout_id='c1320000-3000-4000-8000-000000000009'),1::bigint,
  'failed replace leaves no replacement row');
INSERT INTO m32_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_sets WHERE workout_exercise_id='c1320000-4000-4000-8000-000000000009'),2::bigint,
  'failed replace restores every source set');

SET LOCAL request.jwt.claim.sub = 'c1320000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims = '{"sub":"c1320000-0000-4000-8000-000000000002","role":"authenticated"}';
INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$SELECT public.reschedule_workout_atomic('c1320000-3000-4000-8000-000000000009','2099-02-05','14:00',true,NULL)$sql$,
  'P0001','Workout was not found or is unavailable','foreign trainer cannot reschedule A workout');
INSERT INTO m32_tap_results(result)
SELECT throws_ok($sql$SELECT public.replace_remaining_workout_sets_atomic('c1320000-4000-4000-8000-000000000009','22222222-2222-2222-2222-222222222202',ARRAY['c1320000-4000-4000-8000-000000000009']::uuid[])$sql$,
  'P0001','Workout exercise was not found or is unavailable','foreign trainer cannot replace A sets');

INSERT INTO m32_tap_results(result)
SELECT * FROM finish();

SELECT result AS tap_result
FROM m32_tap_results
ORDER BY ordinal;
ROLLBACK;
