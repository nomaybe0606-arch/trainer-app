BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(29);

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'rls-user-a@coachflow.test', '{}'::jsonb),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 'rls-user-b@coachflow.test', '{}'::jsonb);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET LOCAL request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';
SELECT is(auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'JWT context is User A');

SELECT lives_ok(
  $$
    INSERT INTO public.exercise_library (
      id, trainer_id, name, muscle_group, category, equipment, is_custom
    ) VALUES (
      'aaaaaaaa-0000-4000-8000-000000000001'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'RLS custom exercise A',
      'Test',
      'Test',
      'Без оборудования',
      true
    )
  $$,
  'User A can create an owned custom exercise'
);

SELECT lives_ok(
  $$
    UPDATE public.exercise_library
    SET notes = 'edited by A'
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'::uuid
  $$,
  'User A can edit an owned custom exercise'
);

SELECT results_eq(
  $$
    SELECT count(*)::bigint
    FROM public.exercise_library
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'::uuid
  $$,
  ARRAY[1::bigint],
  'User A can read the owned custom exercise'
);

SET LOCAL request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
SET LOCAL request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';
SELECT is(auth.uid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 'JWT context is User B for exercise isolation');

SELECT results_eq(
  $$
    SELECT count(*)::bigint
    FROM public.exercise_library
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'::uuid
  $$,
  ARRAY[0::bigint],
  'User B cannot read User A custom exercise'
);

SELECT results_eq(
  $$
    WITH changed AS (
      UPDATE public.exercise_library
      SET notes = 'attempted edit by B'
      WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'::uuid
      RETURNING 1
    )
    SELECT count(*)::bigint FROM changed
  $$,
  ARRAY[0::bigint],
  'User B cannot edit User A custom exercise'
);

SET LOCAL request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET LOCAL request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';
SELECT is(auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'JWT context returns to User A for exercise restrictions');

SELECT throws_ok(
  $$
    INSERT INTO public.exercise_library (
      id, trainer_id, name, muscle_group, category, equipment, is_custom
    ) VALUES (
      'aaaaaaaa-0000-4000-8000-000000000002'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'RLS pseudo-system exercise',
      'Test',
      'Test',
      'Без оборудования',
      false
    )
  $$,
  '42501',
  NULL,
  'User A cannot create is_custom=false'
);

SELECT throws_ok(
  $$
    UPDATE public.exercise_library
    SET is_custom = false
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'::uuid
  $$,
  '42501',
  NULL,
  'User A cannot convert a custom exercise into a system exercise'
);

SELECT results_eq(
  $$
    SELECT count(*)::bigint
    FROM public.exercise_library
    WHERE id = '22222222-2222-2222-2222-222222222201'::uuid
  $$,
  ARRAY[1::bigint],
  'A seeded system exercise remains readable'
);

SELECT results_eq(
  $$
    WITH changed AS (
      UPDATE public.exercise_library
      SET notes = 'forbidden system edit'
      WHERE id = '22222222-2222-2222-2222-222222222201'::uuid
      RETURNING 1
    )
    SELECT count(*)::bigint FROM changed
  $$,
  ARRAY[0::bigint],
  'A regular user cannot edit a system exercise'
);

SELECT lives_ok(
  $$
    INSERT INTO public.workout_templates (
      id, trainer_id, name, description, category, is_global
    ) VALUES (
      'aaaaaaaa-1000-4000-8000-000000000001'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'RLS private template A',
      '',
      'trainer',
      false
    )
  $$,
  'User A can create an owned private template'
);

SELECT lives_ok(
  $$
    UPDATE public.workout_templates
    SET description = 'edited by A'
    WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001'::uuid
  $$,
  'User A can edit an owned private template'
);

SET LOCAL request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
SET LOCAL request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';
SELECT is(auth.uid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 'JWT context is User B for template isolation');

SELECT results_eq(
  $$
    SELECT count(*)::bigint
    FROM public.workout_templates
    WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001'::uuid
  $$,
  ARRAY[0::bigint],
  'User B cannot read User A private template'
);

SELECT results_eq(
  $$
    WITH changed AS (
      UPDATE public.workout_templates
      SET description = 'attempted edit by B'
      WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001'::uuid
      RETURNING 1
    )
    SELECT count(*)::bigint FROM changed
  $$,
  ARRAY[0::bigint],
  'User B cannot edit User A private template'
);

SET LOCAL request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET LOCAL request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';
SELECT is(auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'JWT context returns to User A for template restrictions');

SELECT throws_ok(
  $$
    INSERT INTO public.workout_templates (
      id, trainer_id, name, category, is_global
    ) VALUES (
      'aaaaaaaa-1000-4000-8000-000000000002'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'RLS pseudo-global flag',
      'trainer',
      true
    )
  $$,
  '42501',
  NULL,
  'User A cannot create is_global=true'
);

SELECT throws_ok(
  $$
    INSERT INTO public.workout_templates (
      id, trainer_id, name, category, is_global
    ) VALUES (
      'aaaaaaaa-1000-4000-8000-000000000003'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'RLS pseudo-global category',
      ' GLOBAL ',
      false
    )
  $$,
  '42501',
  NULL,
  'User A cannot create category=global'
);

SELECT throws_ok(
  $$
    UPDATE public.workout_templates
    SET is_global = true
    WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001'::uuid
  $$,
  '42501',
  NULL,
  'User A cannot convert a private template using is_global=true'
);

SELECT throws_ok(
  $$
    UPDATE public.workout_templates
    SET category = 'global'
    WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001'::uuid
  $$,
  '42501',
  NULL,
  'User A cannot convert a private template using category=global'
);

SELECT results_eq(
  $$
    SELECT count(*)::bigint
    FROM public.workout_templates
    WHERE id = '11111111-1111-1111-1111-111111111101'::uuid
  $$,
  ARRAY[1::bigint],
  'A seeded system template remains readable'
);

SELECT results_eq(
  $$
    WITH changed AS (
      UPDATE public.workout_templates
      SET description = 'forbidden system edit'
      WHERE id = '11111111-1111-1111-1111-111111111101'::uuid
      RETURNING 1
    )
    SELECT count(*)::bigint FROM changed
  $$,
  ARRAY[0::bigint],
  'A regular user cannot edit a system template'
);

SELECT lives_ok(
  $$
    INSERT INTO public.workout_template_exercises (
      id, template_id, exercise_id, order_index, target_sets, target_reps
    ) VALUES (
      'aaaaaaaa-2000-4000-8000-000000000001'::uuid,
      'aaaaaaaa-1000-4000-8000-000000000001'::uuid,
      '22222222-2222-2222-2222-222222222201'::uuid,
      0,
      3,
      10
    )
  $$,
  'User A can add an exercise to an owned private template'
);

SET LOCAL request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
SET LOCAL request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';
SELECT is(auth.uid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 'JWT context is User B for template-child isolation');

SELECT results_eq(
  $$
    SELECT count(*)::bigint
    FROM public.workout_template_exercises
    WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001'::uuid
  $$,
  ARRAY[0::bigint],
  'User B cannot read User A private template exercises'
);

SELECT results_eq(
  $$
    SELECT (count(*) > 0)::boolean
    FROM public.workout_template_exercises
    WHERE template_id = '11111111-1111-1111-1111-111111111101'::uuid
  $$,
  ARRAY[true],
  'Seeded system template exercises remain readable'
);

SELECT results_eq(
  $$
    WITH changed AS (
      UPDATE public.workout_template_exercises
      SET target_reps = target_reps + 1
      WHERE template_id = '11111111-1111-1111-1111-111111111101'::uuid
      RETURNING 1
    )
    SELECT count(*)::bigint FROM changed
  $$,
  ARRAY[0::bigint],
  'A regular user cannot edit system template exercises'
);

SELECT * FROM finish();
ROLLBACK;
