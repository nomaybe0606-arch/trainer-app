BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;
SELECT plan(20);

/* Disposable/local fixtures. This entire test rolls back. */
INSERT INTO auth.users(id, email, raw_user_meta_data)
VALUES ('c1360000-0000-4000-8000-000000000001', 'reschedule-a@coachflow.test', '{}'::jsonb);
INSERT INTO public.clients(id, trainer_id, first_name)
VALUES ('c1360000-1000-4000-8000-000000000001',
  'c1360000-0000-4000-8000-000000000001', 'Reschedule A');

INSERT INTO public.workouts(id, client_id, trainer_id, name, status, scheduled_date, scheduled_time)
VALUES
 ('c1360000-3000-4000-8000-000000000001','c1360000-1000-4000-8000-000000000001','c1360000-0000-4000-8000-000000000001','undated source','draft',NULL,NULL),
 ('c1360000-3000-4000-8000-000000000002','c1360000-1000-4000-8000-000000000001','c1360000-0000-4000-8000-000000000001','empty appointment','draft','2099-01-02','17:00'),
 ('c1360000-3000-4000-8000-000000000003','c1360000-1000-4000-8000-000000000001','c1360000-0000-4000-8000-000000000001','free undated','draft',NULL,NULL),
 ('c1360000-3000-4000-8000-000000000004','c1360000-1000-4000-8000-000000000001','c1360000-0000-4000-8000-000000000001','free dated','draft','2099-01-03','10:00'),
 ('c1360000-3000-4000-8000-000000000005','c1360000-1000-4000-8000-000000000001','c1360000-0000-4000-8000-000000000001','dated source','draft','2099-01-05','10:00'),
 ('c1360000-3000-4000-8000-000000000006','c1360000-1000-4000-8000-000000000001','c1360000-0000-4000-8000-000000000001','dated appointment','draft','2099-01-06','11:00'),
 ('c1360000-3000-4000-8000-000000000007','c1360000-1000-4000-8000-000000000001','c1360000-0000-4000-8000-000000000001','populated source','draft',NULL,NULL),
 ('c1360000-3000-4000-8000-000000000008','c1360000-1000-4000-8000-000000000001','c1360000-0000-4000-8000-000000000001','populated target','draft','2099-01-07','12:00');

INSERT INTO public.workout_exercises(id, workout_id, exercise_id, order_index, prescribed_sets)
VALUES
 ('c1360000-4000-4000-8000-000000000001','c1360000-3000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201',0,2),
 ('c1360000-4000-4000-8000-000000000005','c1360000-3000-4000-8000-000000000005','22222222-2222-2222-2222-222222222201',0,1),
 ('c1360000-4000-4000-8000-000000000007','c1360000-3000-4000-8000-000000000007','22222222-2222-2222-2222-222222222201',0,1),
 ('c1360000-4000-4000-8000-000000000008','c1360000-3000-4000-8000-000000000008','22222222-2222-2222-2222-222222222202',0,1);
INSERT INTO public.workout_exercise_sets(id, workout_exercise_id, set_number, reps, weight, completed)
VALUES
 ('c1360000-5000-4000-8000-000000000001','c1360000-4000-4000-8000-000000000001',1,12,60,true),
 ('c1360000-5000-4000-8000-000000000002','c1360000-4000-4000-8000-000000000001',2,10,65,true),
 ('c1360000-5000-4000-8000-000000000007','c1360000-4000-4000-8000-000000000007',1,8,70,true),
 ('c1360000-5000-4000-8000-000000000008','c1360000-4000-4000-8000-000000000008',1,8,75,true);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1360000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1360000-0000-4000-8000-000000000001","role":"authenticated"}';

SELECT is(public.reschedule_workout_atomic('c1360000-3000-4000-8000-000000000001','2099-01-02','17:00',true,NULL),
  'c1360000-3000-4000-8000-000000000002'::uuid, 'A: populated undated source merges into empty appointment');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.workouts WHERE id IN
  ('c1360000-3000-4000-8000-000000000001','c1360000-3000-4000-8000-000000000002')),1::bigint,
  'A: only target parent remains');
SELECT is((SELECT count(*) FROM public.workout_exercises WHERE workout_id='c1360000-3000-4000-8000-000000000002'),1::bigint,
  'A: source exercise moved to target');
SELECT is((SELECT count(*) FROM public.workout_exercise_sets WHERE workout_exercise_id='c1360000-4000-4000-8000-000000000001'),2::bigint,
  'A: completed sets preserved');
SELECT is((SELECT id FROM public.workout_exercises WHERE workout_id='c1360000-3000-4000-8000-000000000002'),
  'c1360000-4000-4000-8000-000000000001'::uuid, 'A: physical exercise identity preserved');

SET LOCAL ROLE authenticated;
SELECT is(public.reschedule_workout_atomic('c1360000-3000-4000-8000-000000000003','2099-01-04','09:00',true,NULL),
  'c1360000-3000-4000-8000-000000000003'::uuid, 'B: free slot keeps undated workout ID');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.workouts WHERE id='c1360000-3000-4000-8000-000000000003'
  AND scheduled_date='2099-01-04' AND scheduled_time='09:00'),1::bigint, 'B: one scheduled parent');

SET LOCAL ROLE authenticated;
SELECT is(public.reschedule_workout_atomic('c1360000-3000-4000-8000-000000000004','2099-01-04','10:00',true,NULL),
  'c1360000-3000-4000-8000-000000000004'::uuid, 'C: free slot keeps dated workout ID');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.workouts WHERE id='c1360000-3000-4000-8000-000000000004'
  AND scheduled_date='2099-01-04' AND scheduled_time='10:00'),1::bigint, 'C: one moved parent');

SET LOCAL ROLE authenticated;
SELECT is(public.reschedule_workout_atomic('c1360000-3000-4000-8000-000000000005','2099-01-06','11:00',true,NULL),
  'c1360000-3000-4000-8000-000000000006'::uuid, 'D: dated source merges into empty appointment');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.workouts WHERE id IN
  ('c1360000-3000-4000-8000-000000000005','c1360000-3000-4000-8000-000000000006')),1::bigint,
  'D: only target parent remains');
SELECT is((SELECT id FROM public.workout_exercises WHERE workout_id='c1360000-3000-4000-8000-000000000006'),
  'c1360000-4000-4000-8000-000000000005'::uuid, 'D: exercise identity moved intact');

SET LOCAL ROLE authenticated;
SELECT throws_ok($sql$SELECT public.reschedule_workout_atomic('c1360000-3000-4000-8000-000000000007','2099-01-07','12:00',true,NULL)$sql$,
  '23505','A populated workout already occupies this schedule slot','E: populated target cannot be overwritten');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.workouts WHERE id IN
  ('c1360000-3000-4000-8000-000000000007','c1360000-3000-4000-8000-000000000008')),2::bigint,
  'E: both real workouts remain');
SELECT is((SELECT count(*) FROM public.workout_exercise_sets WHERE id IN
  ('c1360000-5000-4000-8000-000000000007','c1360000-5000-4000-8000-000000000008')),2::bigint,
  'E: neither set graph is lost');

SET LOCAL ROLE authenticated;
SELECT is(public.reschedule_workout_atomic('c1360000-3000-4000-8000-000000000002','2099-01-02','17:00',true,NULL),
  'c1360000-3000-4000-8000-000000000002'::uuid, 'F: repeating the same move is idempotent');
RESET ROLE;
SELECT is((SELECT count(*) FROM public.workouts WHERE client_id='c1360000-1000-4000-8000-000000000001'
  AND scheduled_date='2099-01-02' AND scheduled_time='17:00'),1::bigint,
  'F/G: refetch sees one workout at the slot');
SELECT is((SELECT id FROM public.workouts WHERE client_id='c1360000-1000-4000-8000-000000000001'
  AND scheduled_date='2099-01-02' AND scheduled_time='17:00'),
  'c1360000-3000-4000-8000-000000000002'::uuid, 'H: Dashboard and ClientProfile resolve the same ID');
SELECT is((SELECT array_agg(id ORDER BY id) FROM public.workout_exercise_sets
  WHERE workout_exercise_id='c1360000-4000-4000-8000-000000000001'),
  ARRAY['c1360000-5000-4000-8000-000000000001'::uuid,
        'c1360000-5000-4000-8000-000000000002'::uuid],
  'I: existing set IDs remain attached');
SELECT is((SELECT string_agg(weight::text || 'x' || reps::text || ':' || completed::text, ',' ORDER BY set_number)
  FROM public.workout_exercise_sets
  WHERE workout_exercise_id='c1360000-4000-4000-8000-000000000001'),
  '60x12:true,65x10:true', 'I: weight, reps and completed values survive the merge');

SELECT * FROM finish();
ROLLBACK;
