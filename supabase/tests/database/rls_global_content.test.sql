BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(75);

/*
  Phase 1B-1 candidate qualification.

  Run only through the clean local/disposable test harness after migration 29
  is present in that isolated database. Every fixture is rolled back below.
  Never point this suite at production.
*/

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'rls-user-a@coachflow.test', '{}'::jsonb),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 'rls-user-b@coachflow.test', '{}'::jsonb),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid, 'rls-admin@coachflow.test', '{}'::jsonb);

UPDATE public.user_roles
SET role = 'admin'
WHERE user_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid;

/* User A: exercise ownership, canonical state, and DELETE behavior. */
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET LOCAL request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

SELECT is(auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'JWT context is User A');

SELECT lives_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, muscle_group, category, equipment, is_custom)
    VALUES
      ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       'RLS custom exercise A', 'Test', 'Test', 'Без оборудования', true)$$,
  'User A can create an owned custom exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, muscle_group, category, equipment, is_custom)
    VALUES
      ('aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       'RLS pseudo-system exercise', 'Test', 'Test', 'Без оборудования', false)$$,
  '42501', NULL, 'User A cannot create is_custom=false'
);

SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, muscle_group, category, equipment, is_custom)
    VALUES
      ('aaaaaaaa-0000-4000-8000-000000000003', NULL,
       'RLS forged global exercise', 'Test', 'Test', 'Без оборудования', false)$$,
  '42501', NULL, 'User A cannot create a global system exercise'
);

SELECT throws_ok(
  $$UPDATE public.exercise_library SET is_custom = false
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'User A cannot convert a custom exercise into a system exercise'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.exercise_library
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  ARRAY[1::bigint], 'User A can read the owned custom exercise'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.exercise_library SET notes = 'forbidden system edit'
      WHERE id = '22222222-2222-2222-2222-222222222201' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'A regular user cannot edit a system exercise'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.exercise_library
      WHERE id = '22222222-2222-2222-2222-222222222201' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'User A cannot delete a system exercise'
);

SELECT lives_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, muscle_group, category, equipment, is_custom)
    VALUES
      ('aaaaaaaa-0000-4000-8000-000000000004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
       'RLS disposable exercise A', 'Test', 'Test', 'Без оборудования', true)$$,
  'User A can create a custom exercise for DELETE qualification'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.exercise_library
      WHERE id = 'aaaaaaaa-0000-4000-8000-000000000004' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[1::bigint], 'User A can delete an owned custom exercise'
);

SELECT lives_ok(
  $$INSERT INTO public.feedback (id, user_id, type, message)
    VALUES ('aaaaaaaa-3000-4000-8000-000000000001',
            'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bug', 'RLS feedback from User A')$$,
  'User A can create own feedback for the admin regression scenario'
);

/* User B: private exercise isolation and a cross-reference fixture. */
SET LOCAL request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
SET LOCAL request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';

SELECT is(auth.uid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 'JWT context is User B for exercise isolation');

SELECT lives_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, muscle_group, category, equipment, is_custom)
    VALUES
      ('bbbbbbbb-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
       'RLS private exercise B', 'Test', 'Test', 'Без оборудования', true)$$,
  'User B can create an owned custom exercise fixture'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.exercise_library
    WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001'$$,
  ARRAY[0::bigint], 'User B cannot read User A custom exercise'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.exercise_library SET notes = 'attempted edit by B'
      WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'User B cannot edit User A custom exercise'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.exercise_library
      WHERE id = 'aaaaaaaa-0000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'User B cannot delete User A custom exercise'
);

SELECT lives_ok(
  $$INSERT INTO public.feedback (id, user_id, type, message)
    VALUES ('bbbbbbbb-3000-4000-8000-000000000001',
            'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'idea', 'RLS feedback from User B')$$,
  'User B can create own feedback for the admin regression scenario'
);

/* User A: private templates and global protection. */
SET LOCAL request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET LOCAL request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

SELECT is(auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'JWT context returns to User A for template restrictions');

SELECT lives_ok(
  $$INSERT INTO public.workout_templates
      (id, trainer_id, name, description, category, is_global)
    VALUES ('aaaaaaaa-1000-4000-8000-000000000001',
            'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            'RLS private template A', '', 'trainer', false)$$,
  'User A can create an owned private template'
);

SELECT lives_ok(
  $$UPDATE public.workout_templates SET description = 'edited by A'
    WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001'$$,
  'User A can edit an owned private template'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_templates (id, trainer_id, name, category, is_global)
    VALUES ('aaaaaaaa-1000-4000-8000-000000000002',
            'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            'RLS pseudo-global flag', 'trainer', true)$$,
  '42501', NULL, 'User A cannot create is_global=true'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_templates (id, trainer_id, name, category, is_global)
    VALUES ('aaaaaaaa-1000-4000-8000-000000000003',
            'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            'RLS pseudo-global category', ' GLOBAL ', false)$$,
  '42501', NULL, 'User A cannot create category=global'
);

SELECT throws_ok(
  $$UPDATE public.workout_templates SET is_global = true
    WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001'$$,
  '42501', NULL, 'User A cannot convert a private template using is_global=true'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.workout_templates
    WHERE id = '11111111-1111-1111-1111-111111111101'$$,
  ARRAY[1::bigint], 'A seeded system template remains readable'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workout_templates SET description = 'forbidden system edit'
      WHERE id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'A regular user cannot edit a system template'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_templates
      WHERE id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'User A cannot delete a global system template'
);

/* User B: private template isolation. */
SET LOCAL request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
SET LOCAL request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';

SELECT is(auth.uid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 'JWT context is User B for template isolation');

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.workout_templates
    WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001'$$,
  ARRAY[0::bigint], 'User B cannot read User A private template'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workout_templates SET description = 'attempted edit by B'
      WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'User B cannot edit User A private template'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_templates
      WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'User B cannot delete User A private template'
);

/* Parent/child ownership, global parents, and exercise reference isolation. */
SET LOCAL request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET LOCAL request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

SELECT is(auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'JWT context returns to User A for child ownership');

SELECT lives_ok(
  $$INSERT INTO public.workout_template_exercises
      (id, template_id, exercise_id, order_index, target_sets, target_reps)
    VALUES ('aaaaaaaa-2000-4000-8000-000000000001',
            'aaaaaaaa-1000-4000-8000-000000000001',
            '22222222-2222-2222-2222-222222222201', 0, 3, 10)$$,
  'User A can add a system exercise to an owned private template'
);

SELECT lives_ok(
  $$UPDATE public.workout_template_exercises SET target_reps = 12
    WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001'$$,
  'User A can update a child of an owned private template'
);

SELECT lives_ok(
  $$UPDATE public.workout_template_exercises
    SET exercise_id = 'aaaaaaaa-0000-4000-8000-000000000001'
    WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001'$$,
  'User A can retarget a private child to an owned custom exercise'
);

SELECT lives_ok(
  $$UPDATE public.workout_template_exercises
    SET exercise_id = '22222222-2222-2222-2222-222222222201'
    WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001'$$,
  'User A can retarget a private child to a canonical system exercise'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.workout_template_exercises
    WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001' AND target_reps = 12$$,
  ARRAY[1::bigint], 'User A can read the updated child of an owned private template'
);

SELECT throws_ok(
  $$UPDATE public.workout_template_exercises
    SET template_id = '11111111-1111-1111-1111-111111111101'
    WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001'$$,
  '42501', NULL, 'User A cannot move a private child into a global template'
);

SET LOCAL request.jwt.claim.sub = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
SET LOCAL request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}';

SELECT is(auth.uid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid, 'JWT context is User B for template-child isolation');

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.workout_template_exercises
    WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001'$$,
  ARRAY[0::bigint], 'User B cannot read User A private template exercises'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workout_template_exercises SET target_reps = 99
      WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'User B cannot update a child of User A private template'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_template_exercises
      WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'User B cannot delete a child of User A private template'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_template_exercises
      (id, template_id, exercise_id, order_index)
    VALUES ('bbbbbbbb-2000-4000-8000-000000000001',
            'aaaaaaaa-1000-4000-8000-000000000001',
            '22222222-2222-2222-2222-222222222201', 1)$$,
  '42501', NULL, 'User B cannot add a child to User A private template'
);

SELECT results_eq(
  $$SELECT (count(*) > 0)::boolean FROM public.workout_template_exercises
    WHERE template_id = '11111111-1111-1111-1111-111111111101'$$,
  ARRAY[true], 'Seeded system template exercises remain readable'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workout_template_exercises SET target_reps = target_reps + 1
      WHERE template_id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'A regular user cannot edit system template exercises'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_template_exercises
      WHERE template_id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'User B cannot delete system template exercises'
);

SET LOCAL request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
SET LOCAL request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

SELECT is(auth.uid(), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid, 'JWT context returns to User A for child write restrictions');

SELECT throws_ok(
  $$INSERT INTO public.workout_template_exercises
      (id, template_id, exercise_id, order_index)
    VALUES ('aaaaaaaa-2000-4000-8000-000000000002',
            '11111111-1111-1111-1111-111111111101',
            '22222222-2222-2222-2222-222222222201', 99)$$,
  '42501', NULL, 'User A cannot add a child to a global system template'
);

SELECT throws_ok(
  $$UPDATE public.workout_template_exercises
    SET exercise_id = 'bbbbbbbb-0000-4000-8000-000000000001'
    WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001'$$,
  '42501', NULL, 'User A cannot retarget a private child to User B inaccessible custom exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_template_exercises
      (id, template_id, exercise_id, order_index)
    VALUES ('aaaaaaaa-2000-4000-8000-000000000003',
            'aaaaaaaa-1000-4000-8000-000000000001',
            'bbbbbbbb-0000-4000-8000-000000000001', 2)$$,
  '42501', NULL, 'User A cannot attach User B inaccessible custom exercise'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_template_exercises
      WHERE id = 'aaaaaaaa-2000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[1::bigint], 'User A can delete a child of an owned private template'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_templates
      WHERE id = 'aaaaaaaa-1000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[1::bigint], 'User A can delete an owned private template'
);

/* Anonymous: no write path on any Phase 1B target table. */
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claim.sub = '';
SET LOCAL request.jwt.claims = '{"role":"anon"}';

SELECT is(auth.uid(), NULL::uuid, 'Anonymous JWT context has no user id');

SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, muscle_group, category, equipment, is_custom)
    VALUES ('dddddddd-0000-4000-8000-000000000001', NULL,
            'Anonymous exercise', 'Test', 'Test', 'Без оборудования', false)$$,
  '42501', NULL, 'Anonymous cannot insert an exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_templates (id, trainer_id, name, category, is_global)
    VALUES ('dddddddd-1000-4000-8000-000000000001', NULL,
            'Anonymous template', 'global', true)$$,
  '42501', NULL, 'Anonymous cannot insert a template'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_template_exercises
      (id, template_id, exercise_id, order_index)
    VALUES ('dddddddd-2000-4000-8000-000000000001',
            '11111111-1111-1111-1111-111111111101',
            '22222222-2222-2222-2222-222222222201', 99)$$,
  '42501', NULL, 'Anonymous cannot insert a template child'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.exercise_library SET notes = 'anonymous edit'
      WHERE id = '22222222-2222-2222-2222-222222222201' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'Anonymous cannot update exercises'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workout_templates SET description = 'anonymous edit'
      WHERE id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'Anonymous cannot update templates'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workout_template_exercises SET target_reps = target_reps + 1
      WHERE template_id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'Anonymous cannot update template children'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.exercise_library
      WHERE id = '22222222-2222-2222-2222-222222222201' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'Anonymous cannot delete exercises'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_templates
      WHERE id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'Anonymous cannot delete templates'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_template_exercises
      WHERE template_id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'Anonymous cannot delete template children'
);

/* Admin: preserve feedback workflows without bypassing content RLS. */
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
SET LOCAL request.jwt.claims = '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}';

SELECT is(auth.uid(), 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid, 'JWT context is the admin user');
SELECT is(public.is_admin(), true, 'Admin role remains visible through is_admin()');

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.feedback
    WHERE id IN ('aaaaaaaa-3000-4000-8000-000000000001',
                 'bbbbbbbb-3000-4000-8000-000000000001')$$,
  ARRAY[2::bigint], 'Admin can read feedback from Users A and B'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.feedback SET status = 'resolved', archived_at = now()
      WHERE id = 'bbbbbbbb-3000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[1::bigint], 'Admin can update and archive feedback'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.trainer_profiles
    WHERE id IN ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')$$,
  ARRAY[2::bigint], 'Admin can read trainer profiles required by the feedback dashboard'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.exercise_library SET notes = 'admin system edit'
      WHERE id = '22222222-2222-2222-2222-222222222201' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'Admin role does not bypass system exercise protection'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_templates
      WHERE id = '11111111-1111-1111-1111-111111111101' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'Admin role does not bypass global template DELETE protection'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_template_exercises
      (id, template_id, exercise_id, order_index)
    VALUES ('cccccccc-2000-4000-8000-000000000001',
            '11111111-1111-1111-1111-111111111101',
            '22222222-2222-2222-2222-222222222201', 100)$$,
  '42501', NULL, 'Admin role does not bypass global template-child write protection'
);

SELECT lives_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, muscle_group, category, equipment, is_custom)
    VALUES ('cccccccc-0000-4000-8000-000000000001',
            'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            'RLS admin custom exercise', 'Test', 'Test', 'Без оборудования', true)$$,
  'Admin can still use the normal owned custom exercise workflow'
);

SELECT lives_ok(
  $$INSERT INTO public.workout_templates (id, trainer_id, name, category, is_global)
    VALUES ('cccccccc-1000-4000-8000-000000000001',
            'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            'RLS admin private template', 'trainer', false)$$,
  'Admin can still use the normal owned private template workflow'
);

SELECT lives_ok(
  $$INSERT INTO public.workout_template_exercises
      (id, template_id, exercise_id, order_index)
    VALUES ('cccccccc-2000-4000-8000-000000000002',
            'cccccccc-1000-4000-8000-000000000001',
            'cccccccc-0000-4000-8000-000000000001', 0)$$,
  'Admin can add an owned exercise to an owned private template'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_template_exercises
      WHERE id = 'cccccccc-2000-4000-8000-000000000002' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[1::bigint], 'Admin can delete a child from an owned private template'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.workout_templates
      WHERE id = 'cccccccc-1000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[1::bigint], 'Admin can delete an owned private template'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.exercise_library
      WHERE id = 'cccccccc-0000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[1::bigint], 'Admin can delete an owned custom exercise'
);

WITH tap_finish AS MATERIALIZED (
  SELECT finish() AS diagnostic
)
SELECT
  'phase_1b_migration_29_runtime_tap'::text AS checkpoint,
  75::integer AS planned_assertions,
  count(*) = 0 AS passed,
  coalesce(
    jsonb_agg(diagnostic ORDER BY diagnostic) FILTER (WHERE diagnostic IS NOT NULL),
    '[]'::jsonb
  ) AS diagnostics
FROM tap_finish;

ROLLBACK;
