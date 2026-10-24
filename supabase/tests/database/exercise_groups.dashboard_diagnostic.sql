BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

CREATE TEMP TABLE group_tap_results (
  ordinal bigint GENERATED ALWAYS AS IDENTITY,
  result text NOT NULL
);
GRANT INSERT, SELECT ON TABLE group_tap_results TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE group_tap_results_ordinal_seq TO authenticated;

INSERT INTO group_tap_results(result)
SELECT plan(20);

INSERT INTO auth.users(id, email, raw_user_meta_data) VALUES
  ('c1330000-0000-4000-8000-000000000001','groups-a@coachflow.test','{}'::jsonb),
  ('c1330000-0000-4000-8000-000000000002','groups-b@coachflow.test','{}'::jsonb);
INSERT INTO public.clients(id, trainer_id, first_name) VALUES
  ('c1330000-1000-4000-8000-000000000001','c1330000-0000-4000-8000-000000000001','Groups A'),
  ('c1330000-1000-4000-8000-000000000002','c1330000-0000-4000-8000-000000000002','Groups B');

CREATE TEMP TABLE group_test_state(key text PRIMARY KEY, value uuid);
GRANT SELECT, INSERT, UPDATE ON group_test_state TO authenticated;

CREATE FUNCTION pg_temp.fail_group_slot_insert()
RETURNS trigger LANGUAGE plpgsql AS $failpoint$
BEGIN
  IF current_setting('groups.failpoint', true) = 'slot_insert' THEN
    RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='Injected group slot failure';
  END IF;
  RETURN NEW;
END
$failpoint$;
CREATE TRIGGER group_slot_failure
  AFTER INSERT ON public.workout_exercise_group_slots
  FOR EACH ROW EXECUTE FUNCTION pg_temp.fail_group_slot_insert();

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1330000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1330000-0000-4000-8000-000000000001","role":"authenticated"}';

INSERT INTO group_test_state(key,value)
SELECT 'superset', public.save_workout_plan_atomic(
  NULL,NULL,'c1330000-1000-4000-8000-000000000001','group superset',
  '2099-03-01','10:00',
  '[
    {"exercise_id":"22222222-2222-2222-2222-222222222201","sets":3,"reps":8,"rest_seconds":90,"group_id":"c1330000-3000-4000-8000-000000000001","group_slot_id":"c1330000-4000-4000-8000-000000000001","group_order":0,"continuation_index":0,"round_offset":0,"group_rest_between_exercises_seconds":0,"group_rest_between_rounds_seconds":90},
    {"exercise_id":"22222222-2222-2222-2222-222222222202","sets":3,"reps":8,"rest_seconds":90,"group_id":"c1330000-3000-4000-8000-000000000001","group_slot_id":"c1330000-4000-4000-8000-000000000002","group_order":1,"continuation_index":0,"round_offset":0,"group_rest_between_exercises_seconds":0,"group_rest_between_rounds_seconds":90}
  ]'::jsonb,NULL
);

INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_groups
  WHERE workout_id=(SELECT value FROM group_test_state WHERE key='superset')),1::bigint,
  'grouped save creates one exercise group');
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_group_slots
  WHERE workout_id=(SELECT value FROM group_test_state WHERE key='superset')),2::bigint,
  'two logical slots form a superset');
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(DISTINCT slot.id)
  FROM public.workout_exercise_group_slots slot
  JOIN public.workout_exercises exercise ON exercise.group_slot_id=slot.id
  WHERE slot.workout_id=(SELECT value FROM group_test_state WHERE key='superset')),2::bigint,
  'group cardinality counts slots rather than exercise rows');

INSERT INTO group_test_state(key,value)
SELECT 'triset', public.save_workout_plan_atomic(
  NULL,NULL,'c1330000-1000-4000-8000-000000000001','group triset',NULL,NULL,
  '[
    {"exercise_id":"22222222-2222-2222-2222-222222222201","sets":1,"reps":8,"rest_seconds":30,"group_id":"c1330000-3000-4000-8000-000000000002","group_slot_id":"c1330000-4000-4000-8000-000000000003","group_order":0,"group_rest_between_exercises_seconds":10,"group_rest_between_rounds_seconds":60},
    {"exercise_id":"22222222-2222-2222-2222-222222222202","sets":1,"reps":8,"rest_seconds":30,"group_id":"c1330000-3000-4000-8000-000000000002","group_slot_id":"c1330000-4000-4000-8000-000000000004","group_order":1,"group_rest_between_exercises_seconds":10,"group_rest_between_rounds_seconds":60},
    {"exercise_id":"22222222-2222-2222-2222-222222222203","sets":1,"reps":8,"rest_seconds":30,"group_id":"c1330000-3000-4000-8000-000000000002","group_slot_id":"c1330000-4000-4000-8000-000000000005","group_order":2,"group_rest_between_exercises_seconds":10,"group_rest_between_rounds_seconds":60}
  ]'::jsonb,NULL
);
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_group_slots
  WHERE workout_id=(SELECT value FROM group_test_state WHERE key='triset')),3::bigint,
  'three logical slots form a triset');

INSERT INTO group_test_state(key,value)
SELECT 'singleton', public.save_workout_plan_atomic(
  NULL,NULL,'c1330000-1000-4000-8000-000000000001','group singleton',NULL,NULL,
  '[{"exercise_id":"22222222-2222-2222-2222-222222222201","sets":1,"reps":8,"rest_seconds":30,"group_id":"c1330000-3000-4000-8000-000000000003","group_slot_id":"c1330000-4000-4000-8000-000000000006","group_order":0,"group_rest_between_exercises_seconds":0,"group_rest_between_rounds_seconds":60}]'::jsonb,NULL
);
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_groups
  WHERE workout_id=(SELECT value FROM group_test_state WHERE key='singleton')),0::bigint,
  'a singleton group dissolves in the saving transaction');
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercises
  WHERE workout_id=(SELECT value FROM group_test_state WHERE key='singleton')
    AND group_slot_id IS NOT NULL),0::bigint,
  'a single non-continuation exercise becomes an old-compatible ungrouped row');

CREATE TEMP TABLE preserved_slot AS
SELECT exercise.id AS exercise_id, exercise.group_slot_id
FROM public.workout_exercises exercise
WHERE exercise.workout_id=(SELECT value FROM group_test_state WHERE key='superset')
ORDER BY exercise.order_index LIMIT 1;
UPDATE public.workout_exercises
SET exercise_id='22222222-2222-2222-2222-222222222204',
    is_substitution=true,
    original_exercise_id='22222222-2222-2222-2222-222222222201'
WHERE id=(SELECT exercise_id FROM preserved_slot);
INSERT INTO group_tap_results(result)
SELECT is((SELECT group_slot_id FROM public.workout_exercises
  WHERE id=(SELECT exercise_id FROM preserved_slot)),
  (SELECT group_slot_id FROM preserved_slot),
  'full replacement preserves the logical slot');

UPDATE public.workout_exercise_sets SET completed=true
WHERE id=(SELECT workout_set.id FROM public.workout_exercise_sets workout_set
  WHERE workout_set.workout_exercise_id=(SELECT exercise_id FROM preserved_slot)
  ORDER BY workout_set.set_number LIMIT 1);
INSERT INTO group_tap_results(result)
SELECT lives_ok(format(
  'SELECT public.replace_remaining_workout_sets_atomic(%L,%L,ARRAY[%s]::uuid[])',
  (SELECT exercise_id FROM preserved_slot),
  '22222222-2222-2222-2222-222222222205',
  (SELECT string_agg(quote_literal(id::text),',' ORDER BY order_index)
   FROM public.workout_exercises
   WHERE workout_id=(SELECT value FROM group_test_state WHERE key='superset'))
), 'partial replacement succeeds inside a grouped slot');
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercises
  WHERE group_slot_id=(SELECT group_slot_id FROM preserved_slot)),2::bigint,
  'partial replacement creates a segment, not a third group slot');
INSERT INTO group_tap_results(result)
SELECT is((SELECT string_agg(continuation_index::text||':'||round_offset::text,','
  ORDER BY continuation_index) FROM public.workout_exercises
  WHERE group_slot_id=(SELECT group_slot_id FROM preserved_slot)),'0:0,1:1',
  'partial replacement records the continuation index and logical round offset');

CREATE TEMP TABLE first_replacement AS
SELECT id FROM public.workout_exercises
WHERE group_slot_id=(SELECT group_slot_id FROM preserved_slot)
  AND continuation_index=1;
UPDATE public.workout_exercise_sets SET completed=true
WHERE id=(SELECT workout_set.id FROM public.workout_exercise_sets workout_set
  WHERE workout_set.workout_exercise_id=(SELECT id FROM first_replacement)
  ORDER BY workout_set.set_number LIMIT 1);
INSERT INTO group_tap_results(result)
SELECT lives_ok(format(
  'SELECT public.replace_remaining_workout_sets_atomic(%L,%L,ARRAY[%s]::uuid[])',
  (SELECT id FROM first_replacement),
  '22222222-2222-2222-2222-222222222206',
  (SELECT string_agg(quote_literal(id::text),',' ORDER BY order_index)
   FROM public.workout_exercises
   WHERE workout_id=(SELECT value FROM group_test_state WHERE key='superset'))
), 'a continuation segment can itself be partially replaced');
INSERT INTO group_tap_results(result)
SELECT is((SELECT string_agg(continuation_index::text||':'||round_offset::text,','
  ORDER BY continuation_index) FROM public.workout_exercises
  WHERE group_slot_id=(SELECT group_slot_id FROM preserved_slot)),'0:0,1:1,2:2',
  'repeated partial replacement creates one contiguous continuation chain');
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_group_slots
  WHERE workout_id=(SELECT value FROM group_test_state WHERE key='superset')),2::bigint,
  'repeated replacement does not change derived superset cardinality');

INSERT INTO public.workout_exercises(
  id,workout_id,exercise_id,order_index,prescribed_sets,prescribed_reps
) VALUES (
  'c1330000-4500-4000-8000-000000000001',
  (SELECT value FROM group_test_state WHERE key='superset'),
  '22222222-2222-2222-2222-222222222207',4,1,8
);
INSERT INTO group_tap_results(result)
SELECT lives_ok(format($format$
  DO $body$ DECLARE ids uuid[]; BEGIN
    SELECT ARRAY['c1330000-4500-4000-8000-000000000001'::uuid]
      || array_agg(exercise.id ORDER BY slot.position, exercise.continuation_index)
    INTO ids
    FROM public.workout_exercises exercise
    JOIN public.workout_exercise_group_slots slot ON slot.id=exercise.group_slot_id
    WHERE exercise.workout_id=%L;
    UPDATE public.workout_exercises SET order_index=-100-row_number
    FROM (SELECT unnest(ids) AS id, generate_subscripts(ids,1) AS row_number) ordered
    WHERE workout_exercises.id=ordered.id;
    UPDATE public.workout_exercises SET order_index=ordered.row_number-1
    FROM (SELECT unnest(ids) AS id, generate_subscripts(ids,1) AS row_number) ordered
    WHERE workout_exercises.id=ordered.id;
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
  END $body$
$format$, (SELECT value FROM group_test_state WHERE key='superset')),
  'reorder moves a logical slot with every continuation segment');

SET LOCAL request.jwt.claim.sub = 'c1330000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims = '{"sub":"c1330000-0000-4000-8000-000000000002","role":"authenticated"}';
INSERT INTO group_tap_results(result)
SELECT throws_ok(format(
  'SELECT public.save_workout_plan_atomic(%L,NULL,%L,%L,NULL,NULL,%L::jsonb,NULL)',
  (SELECT value FROM group_test_state WHERE key='superset'),
  'c1330000-1000-4000-8000-000000000002','foreign grouped edit','[]'),
  'P0001','Workout was not found or is unavailable',
  'a foreign trainer cannot edit a grouped workout');

SET LOCAL request.jwt.claim.sub = 'c1330000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1330000-0000-4000-8000-000000000001","role":"authenticated"}';
SELECT set_config('groups.failpoint','slot_insert',true);
INSERT INTO group_tap_results(result)
SELECT throws_ok($sql$
  SELECT public.save_workout_plan_atomic(NULL,NULL,
    'c1330000-1000-4000-8000-000000000001','group rollback',NULL,NULL,
    '[
      {"exercise_id":"22222222-2222-2222-2222-222222222201","sets":1,"reps":1,"rest_seconds":1,"group_id":"c1330000-3000-4000-8000-000000000004","group_slot_id":"c1330000-4000-4000-8000-000000000007","group_order":0,"group_rest_between_exercises_seconds":0,"group_rest_between_rounds_seconds":60},
      {"exercise_id":"22222222-2222-2222-2222-222222222202","sets":1,"reps":1,"rest_seconds":1,"group_id":"c1330000-3000-4000-8000-000000000004","group_slot_id":"c1330000-4000-4000-8000-000000000008","group_order":1,"group_rest_between_exercises_seconds":0,"group_rest_between_rounds_seconds":60}
    ]'::jsonb,NULL)
$sql$,'P0001','Injected group slot failure','group creation failure aborts the aggregate save');
SELECT set_config('groups.failpoint','',true);
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workouts WHERE name='group rollback'),0::bigint,
  'rollback leaves no parent workout or group residue');

INSERT INTO public.workouts(id,client_id,trainer_id,name,status,scheduled_date,scheduled_time)
VALUES ('c1330000-6000-4000-8000-000000000001',
  'c1330000-1000-4000-8000-000000000001',
  'c1330000-0000-4000-8000-000000000001','group merge target','draft',
  '2099-03-02','11:00');
INSERT INTO group_tap_results(result)
SELECT is(public.reschedule_workout_atomic(
  (SELECT value FROM group_test_state WHERE key='superset'),
  '2099-03-02','11:00',true,'group merged'),
  'c1330000-6000-4000-8000-000000000001'::uuid,
  'reschedule merges a grouped workout into an empty target');
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_group_slots
  WHERE workout_id='c1330000-6000-4000-8000-000000000001'),2::bigint,
  'merge reparents the complete logical group graph');

INSERT INTO public.workout_templates(id,trainer_id,name,category,is_global)
VALUES ('c1330000-7000-4000-8000-000000000001',
  'c1330000-0000-4000-8000-000000000001','group template','trainer',false);
INSERT INTO public.workout_template_exercise_groups(
  id,template_id,rest_between_exercises_seconds,rest_between_rounds_seconds
) VALUES ('c1330000-7100-4000-8000-000000000001',
  'c1330000-7000-4000-8000-000000000001',5,75);
INSERT INTO public.workout_template_exercises(
  template_id,exercise_id,order_index,target_sets,target_reps,rest_seconds,
  group_id,group_order
) VALUES
 ('c1330000-7000-4000-8000-000000000001','22222222-2222-2222-2222-222222222201',0,2,8,30,'c1330000-7100-4000-8000-000000000001',0),
 ('c1330000-7000-4000-8000-000000000001','22222222-2222-2222-2222-222222222202',1,2,8,30,'c1330000-7100-4000-8000-000000000001',1);
INSERT INTO group_test_state(key,value)
SELECT 'template_workout',public.save_workout_plan_atomic(
  NULL,'c1330000-7000-4000-8000-000000000001',
  'c1330000-1000-4000-8000-000000000001','from group template',NULL,NULL,
  '[
    {"exercise_id":"22222222-2222-2222-2222-222222222201","sets":2,"reps":8,"rest_seconds":30},
    {"exercise_id":"22222222-2222-2222-2222-222222222202","sets":2,"reps":8,"rest_seconds":30}
  ]'::jsonb,NULL);
INSERT INTO group_tap_results(result)
SELECT is((SELECT count(*) FROM public.workout_exercise_group_slots
  WHERE workout_id=(SELECT value FROM group_test_state WHERE key='template_workout')),2::bigint,
  'an exact template copy materializes fresh runtime logical slots');

INSERT INTO group_tap_results(result)
SELECT * FROM finish();

SELECT string_agg(result, E'\n' ORDER BY ordinal) AS full_pgtap_output
FROM group_tap_results;
ROLLBACK;
