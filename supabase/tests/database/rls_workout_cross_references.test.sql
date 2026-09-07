BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

SELECT plan(56);

/*
  Phase 1C migration-30 runtime qualification.

  Run only on a clean local or disposable database after migration 30. Every
  fixture and mutation is rolled back. Never point this file at production.
*/

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('c1000000-0000-4000-8000-000000000001', 'phase1c-a@coachflow.test', '{}'::jsonb),
  ('c1000000-0000-4000-8000-000000000002', 'phase1c-b@coachflow.test', '{}'::jsonb);

/* Canonical system targets can only be created by the fixture owner. */
INSERT INTO public.exercise_library (id, trainer_id, name, is_custom)
VALUES ('c1000000-1000-4000-8000-000000000001', NULL, 'Phase 1C system exercise', false);

INSERT INTO public.workout_templates (id, trainer_id, name, category, is_global)
VALUES ('c1000000-2000-4000-8000-000000000001', NULL, 'Phase 1C system template', 'global', true);

/* User A owns a client, custom exercise, private template and workout. */
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1000000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}';

SELECT is(auth.uid(), 'c1000000-0000-4000-8000-000000000001'::uuid,
  'JWT context is User A');

SELECT lives_ok(
  $$INSERT INTO public.clients (id, trainer_id, first_name)
    VALUES ('c1000000-3000-4000-8000-000000000001',
            'c1000000-0000-4000-8000-000000000001', 'Client A')$$,
  'User A can create own client fixture'
);

SELECT lives_ok(
  $$INSERT INTO public.exercise_library (id, trainer_id, name, is_custom)
    VALUES ('c1000000-1000-4000-8000-000000000002',
            'c1000000-0000-4000-8000-000000000001',
            'Phase 1C custom exercise A', true)$$,
  'User A can create own custom exercise fixture'
);

SELECT lives_ok(
  $$INSERT INTO public.workout_templates
      (id, trainer_id, name, category, is_global)
    VALUES ('c1000000-2000-4000-8000-000000000002',
            'c1000000-0000-4000-8000-000000000001',
            'Phase 1C private template A', 'trainer', false)$$,
  'User A can create own private template fixture'
);

SELECT lives_ok(
  $$INSERT INTO public.workouts
      (id, client_id, trainer_id, template_id, name, status)
    VALUES ('c1000000-4000-4000-8000-000000000001',
            'c1000000-3000-4000-8000-000000000001',
            'c1000000-0000-4000-8000-000000000001',
            'c1000000-2000-4000-8000-000000000002',
            'A own-template workout', 'draft')$$,
  'User A can create a workout from own private template'
);

SELECT lives_ok(
  $$INSERT INTO public.workouts
      (id, client_id, trainer_id, template_id, name, status)
    VALUES ('c1000000-4000-4000-8000-000000000002',
            'c1000000-3000-4000-8000-000000000001',
            'c1000000-0000-4000-8000-000000000001',
            'c1000000-2000-4000-8000-000000000001',
            'A system-template workout', 'draft')$$,
  'User A can create a workout from canonical system template'
);

SELECT lives_ok(
  $$INSERT INTO public.workouts
      (id, client_id, trainer_id, template_id, name, status)
    VALUES ('c1000000-4000-4000-8000-000000000003',
            'c1000000-3000-4000-8000-000000000001',
            'c1000000-0000-4000-8000-000000000001',
            NULL, 'A detached workout', 'completed')$$,
  'Nullable workout template remains allowed'
);

/* User B creates foreign targets and a foreign parent. */
SET LOCAL request.jwt.claim.sub = 'c1000000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}';

SELECT is(auth.uid(), 'c1000000-0000-4000-8000-000000000002'::uuid,
  'JWT context is User B');

SELECT lives_ok(
  $$INSERT INTO public.clients (id, trainer_id, first_name)
    VALUES ('c1000000-3000-4000-8000-000000000002',
            'c1000000-0000-4000-8000-000000000002', 'Client B')$$,
  'User B can create own client fixture'
);

SELECT lives_ok(
  $$INSERT INTO public.exercise_library (id, trainer_id, name, is_custom)
    VALUES ('c1000000-1000-4000-8000-000000000003',
            'c1000000-0000-4000-8000-000000000002',
            'Phase 1C custom exercise B', true)$$,
  'User B can create foreign custom target fixture'
);

SELECT lives_ok(
  $$INSERT INTO public.workout_templates
      (id, trainer_id, name, category, is_global)
    VALUES ('c1000000-2000-4000-8000-000000000003',
            'c1000000-0000-4000-8000-000000000002',
            'Phase 1C private template B', 'trainer', false)$$,
  'User B can create foreign private template fixture'
);

SELECT lives_ok(
  $$INSERT INTO public.workouts
      (id, client_id, trainer_id, template_id, name)
    VALUES ('c1000000-4000-4000-8000-000000000004',
            'c1000000-3000-4000-8000-000000000002',
            'c1000000-0000-4000-8000-000000000002',
            'c1000000-2000-4000-8000-000000000003',
            'B private workout')$$,
  'User B can create own private workout fixture'
);

/* Workout template reference checks for User A. */
SET LOCAL request.jwt.claim.sub = 'c1000000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}';

SELECT throws_ok(
  $$INSERT INTO public.workouts
      (id, client_id, trainer_id, template_id, name)
    VALUES ('c1000000-4000-4000-8000-000000000005',
            'c1000000-3000-4000-8000-000000000001',
            'c1000000-0000-4000-8000-000000000001',
            'c1000000-2000-4000-8000-000000000003', 'Foreign template')$$,
  '42501', NULL, 'User A cannot insert a workout with User B private template'
);

SELECT throws_ok(
  $$INSERT INTO public.workouts
      (id, client_id, trainer_id, template_id, name)
    VALUES ('c1000000-4000-4000-8000-000000000006',
            'c1000000-3000-4000-8000-000000000001',
            'c1000000-0000-4000-8000-000000000001',
            'c1000000-2000-4000-8000-000000000099', 'Missing template')$$,
  '42501', NULL, 'User A cannot insert a workout with a missing template'
);

SELECT lives_ok(
  $$UPDATE public.workouts
    SET template_id = 'c1000000-2000-4000-8000-000000000001'
    WHERE id = 'c1000000-4000-4000-8000-000000000001'$$,
  'User A can update own workout to canonical system template'
);

SELECT throws_ok(
  $$UPDATE public.workouts
    SET template_id = 'c1000000-2000-4000-8000-000000000003'
    WHERE id = 'c1000000-4000-4000-8000-000000000001'$$,
  '42501', NULL, 'User A cannot update own workout to User B private template'
);

SELECT lives_ok(
  $$UPDATE public.workouts SET template_id = NULL
    WHERE id = 'c1000000-4000-4000-8000-000000000001'$$,
  'User A can detach a workout from its template'
);

/* Current and original workout-exercise references. */
SELECT lives_ok(
  $$INSERT INTO public.workout_exercises
      (id, workout_id, exercise_id, original_exercise_id, order_index)
    VALUES ('c1000000-5000-4000-8000-000000000001',
            'c1000000-4000-4000-8000-000000000003',
            'c1000000-1000-4000-8000-000000000002', NULL, 0)$$,
  'User A can insert own custom exercise with NULL original reference'
);

SELECT lives_ok(
  $$INSERT INTO public.workout_exercises
      (id, workout_id, exercise_id, original_exercise_id, order_index, is_substitution)
    VALUES ('c1000000-5000-4000-8000-000000000002',
            'c1000000-4000-4000-8000-000000000003',
            'c1000000-1000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000002', 1, true)$$,
  'User A can insert system current and own custom original targets'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_exercises
      (id, workout_id, exercise_id, order_index)
    VALUES ('c1000000-5000-4000-8000-000000000003',
            'c1000000-4000-4000-8000-000000000003',
            'c1000000-1000-4000-8000-000000000003', 2)$$,
  '42501', NULL, 'User A cannot insert User B custom current exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_exercises
      (id, workout_id, exercise_id, order_index)
    VALUES ('c1000000-5000-4000-8000-000000000004',
            'c1000000-4000-4000-8000-000000000003',
            'c1000000-1000-4000-8000-000000000099', 2)$$,
  '42501', NULL, 'User A cannot insert a missing current exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_exercises
      (id, workout_id, exercise_id, order_index)
    VALUES ('c1000000-5000-4000-8000-000000000098',
            'c1000000-4000-4000-8000-000000000003', NULL, 2)$$,
  '42501', NULL,
  'User A cannot insert NULL into non-null current exercise reference'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_exercises
      (id, workout_id, exercise_id, original_exercise_id, order_index)
    VALUES ('c1000000-5000-4000-8000-000000000005',
            'c1000000-4000-4000-8000-000000000003',
            'c1000000-1000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000003', 2)$$,
  '42501', NULL, 'User A cannot insert User B custom original exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_exercises
      (id, workout_id, exercise_id, original_exercise_id, order_index)
    VALUES ('c1000000-5000-4000-8000-000000000006',
            'c1000000-4000-4000-8000-000000000003',
            'c1000000-1000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000099', 2)$$,
  '42501', NULL, 'User A cannot insert a missing original exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.workout_exercises
      (id, workout_id, exercise_id, order_index)
    VALUES ('c1000000-5000-4000-8000-000000000007',
            'c1000000-4000-4000-8000-000000000004',
            'c1000000-1000-4000-8000-000000000001', 0)$$,
  '42501', NULL, 'User A cannot insert through User B workout parent'
);

SELECT lives_ok(
  $$UPDATE public.workout_exercises
    SET exercise_id = 'c1000000-1000-4000-8000-000000000001',
        original_exercise_id = 'c1000000-1000-4000-8000-000000000002',
        is_substitution = true
    WHERE id = 'c1000000-5000-4000-8000-000000000001'$$,
  'User A can update current/original to permitted substitution targets'
);

SELECT throws_ok(
  $$UPDATE public.workout_exercises
    SET exercise_id = 'c1000000-1000-4000-8000-000000000003'
    WHERE id = 'c1000000-5000-4000-8000-000000000001'$$,
  '42501', NULL, 'User A cannot update current exercise to User B custom target'
);

SELECT throws_ok(
  $$UPDATE public.workout_exercises
    SET original_exercise_id = 'c1000000-1000-4000-8000-000000000003'
    WHERE id = 'c1000000-5000-4000-8000-000000000001'$$,
  '42501', NULL, 'User A cannot update original exercise to User B custom target'
);

SELECT lives_ok(
  $$UPDATE public.workout_exercises SET original_exercise_id = NULL
    WHERE id = 'c1000000-5000-4000-8000-000000000002'$$,
  'Nullable original exercise remains allowed on UPDATE'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM public.workout_exercises
    WHERE workout_id = 'c1000000-4000-4000-8000-000000000003'$$,
  ARRAY[2::bigint], 'Existing valid completed-workout rows remain readable'
);

SELECT results_eq(
  $$SELECT original_exercise_id FROM public.workout_exercises
    WHERE id = 'c1000000-5000-4000-8000-000000000001'$$,
  ARRAY['c1000000-1000-4000-8000-000000000002'::uuid],
  'Denied updates do not corrupt historical substitution lineage'
);

/* Hidden-exercise INSERT and upsert UPDATE behavior. */
SELECT lives_ok(
  $$INSERT INTO public.trainer_hidden_exercises (trainer_id, exercise_id)
    VALUES ('c1000000-0000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000001')$$,
  'User A can hide a canonical system exercise'
);

SELECT lives_ok(
  $$INSERT INTO public.trainer_hidden_exercises (trainer_id, exercise_id)
    VALUES ('c1000000-0000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000002')$$,
  'User A can hide own custom exercise'
);

SELECT lives_ok(
  $$INSERT INTO public.trainer_hidden_exercises (trainer_id, exercise_id)
    VALUES ('c1000000-0000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000001')
    ON CONFLICT (trainer_id, exercise_id)
    DO UPDATE SET created_at = EXCLUDED.created_at$$,
  'Repeated hidden-exercise upsert keeps its UPDATE path working'
);

SELECT throws_ok(
  $$INSERT INTO public.trainer_hidden_exercises (trainer_id, exercise_id)
    VALUES ('c1000000-0000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000003')$$,
  '42501', NULL, 'User A cannot hide User B custom exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.trainer_hidden_exercises (trainer_id, exercise_id)
    VALUES ('c1000000-0000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000099')$$,
  '42501', NULL, 'User A cannot hide a missing exercise'
);

SELECT throws_ok(
  $$INSERT INTO public.trainer_hidden_exercises (trainer_id, exercise_id)
    VALUES ('c1000000-0000-4000-8000-000000000001', NULL)$$,
  '42501', NULL, 'User A cannot hide a NULL exercise target'
);

SELECT throws_ok(
  $$INSERT INTO public.trainer_hidden_exercises (trainer_id, exercise_id)
    VALUES ('c1000000-0000-4000-8000-000000000002',
            'c1000000-1000-4000-8000-000000000001')$$,
  '42501', NULL, 'User A cannot forge User B as hidden-row owner'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.trainer_hidden_exercises
      WHERE trainer_id = 'c1000000-0000-4000-8000-000000000001'
        AND exercise_id = 'c1000000-1000-4000-8000-000000000002'
      RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[1::bigint], 'User A can unhide own exercise'
);

/* Cross-tenant source-row operations remain invisible. */
SET LOCAL request.jwt.claim.sub = 'c1000000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims = '{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}';

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workouts SET name = 'B attempted edit'
      WHERE id = 'c1000000-4000-4000-8000-000000000003' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'User B cannot update User A workout'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workout_exercises SET notes = 'B attempted edit'
      WHERE id = 'c1000000-5000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'User B cannot update User A workout exercise'
);

SELECT results_eq(
  $$WITH deleted AS (
      DELETE FROM public.trainer_hidden_exercises
      WHERE trainer_id = 'c1000000-0000-4000-8000-000000000001'
      RETURNING 1
    ) SELECT count(*)::bigint FROM deleted$$,
  ARRAY[0::bigint], 'User B cannot delete User A hidden rows'
);

/* Anonymous callers have no write policy. */
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claim.sub = '';
SET LOCAL request.jwt.claims = '{"role":"anon"}';

SELECT throws_ok(
  $$INSERT INTO public.workouts (client_id, trainer_id, name)
    VALUES ('c1000000-3000-4000-8000-000000000001',
            'c1000000-0000-4000-8000-000000000001', 'Anonymous workout')$$,
  '42501', NULL, 'Anonymous cannot insert workouts'
);

SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.workout_exercises SET notes = 'anonymous'
      WHERE id = 'c1000000-5000-4000-8000-000000000001' RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint], 'Anonymous cannot update workout exercises'
);

SELECT throws_ok(
  $$INSERT INTO public.trainer_hidden_exercises (trainer_id, exercise_id)
    VALUES ('c1000000-0000-4000-8000-000000000001',
            'c1000000-1000-4000-8000-000000000001')$$,
  '42501', NULL, 'Anonymous cannot insert hidden exercises'
);

/* Exact catalog contract: policies, nullability, and unchanged FK actions. */
RESET ROLE;

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_policies
    WHERE schemaname = 'public' AND tablename = 'workouts'$$,
  ARRAY[4::bigint], 'workouts has exactly four command-specific policies'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_policies
    WHERE schemaname = 'public' AND tablename = 'workout_exercises'$$,
  ARRAY[4::bigint], 'workout_exercises has exactly four command-specific policies'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_policies
    WHERE schemaname = 'public' AND tablename = 'trainer_hidden_exercises'$$,
  ARRAY[4::bigint], 'trainer_hidden_exercises has exactly four command-specific policies'
);

SELECT set_eq(
  $$SELECT tablename::text || '|' || policyname::text || '|' || cmd::text
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises')$$,
  $$VALUES
    ('workouts|Trainers read own workouts|SELECT'::text),
    ('workouts|Trainers create own workouts|INSERT'),
    ('workouts|Trainers update own workouts|UPDATE'),
    ('workouts|Trainers delete own workouts|DELETE'),
    ('workout_exercises|Trainers read exercises in own workouts|SELECT'),
    ('workout_exercises|Trainers create exercises in own workouts|INSERT'),
    ('workout_exercises|Trainers update exercises in own workouts|UPDATE'),
    ('workout_exercises|Trainers delete exercises from own workouts|DELETE'),
    ('trainer_hidden_exercises|Trainers read own hidden exercises|SELECT'),
    ('trainer_hidden_exercises|Trainers hide permitted exercises|INSERT'),
    ('trainer_hidden_exercises|Trainers update own hidden exercises|UPDATE'),
    ('trainer_hidden_exercises|Trainers unhide own exercises|DELETE')$$,
  'Policy catalog exactly matches the Phase 1C candidate matrix'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises')
      AND permissive = 'PERMISSIVE'
      AND roles = ARRAY['authenticated']::name[]$$,
  ARRAY[12::bigint], 'All candidate policies are permissive authenticated-only'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND policyname IN (
        'Workouts are owned by trainer',
        'Workout exercises follow workout ownership',
        'Trainers manage own hidden exercises'
      )$$,
  ARRAY[0::bigint], 'All superseded broad policies are absent'
);

SELECT results_eq(
  $$SELECT count(*)::bigint
    FROM pg_catalog.pg_attribute
    WHERE (attrelid, attname, attnotnull) IN (
      ('public.workouts'::regclass, 'template_id', false),
      ('public.workout_exercises'::regclass, 'exercise_id', true),
      ('public.workout_exercises'::regclass, 'original_exercise_id', false),
      ('public.trainer_hidden_exercises'::regclass, 'exercise_id', true)
    )$$,
  ARRAY[4::bigint], 'Candidate preserves all four column nullability contracts'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = c.conrelid AND c.conkey = ARRAY[a.attnum]::smallint[]
    WHERE c.conrelid = 'public.workouts'::regclass
      AND c.confrelid = 'public.workout_templates'::regclass
      AND a.attname = 'template_id' AND c.contype = 'f'
      AND c.convalidated AND c.confdeltype = 'n'$$,
  ARRAY[1::bigint], 'workouts.template_id FK remains validated ON DELETE SET NULL'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = c.conrelid AND c.conkey = ARRAY[a.attnum]::smallint[]
    WHERE c.conrelid = 'public.workout_exercises'::regclass
      AND c.confrelid = 'public.exercise_library'::regclass
      AND a.attname = 'exercise_id' AND c.contype = 'f'
      AND c.convalidated AND c.confdeltype = 'r'$$,
  ARRAY[1::bigint], 'workout_exercises.exercise_id FK remains validated RESTRICT'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = c.conrelid AND c.conkey = ARRAY[a.attnum]::smallint[]
    WHERE c.conrelid = 'public.workout_exercises'::regclass
      AND c.confrelid = 'public.exercise_library'::regclass
      AND a.attname = 'original_exercise_id' AND c.contype = 'f'
      AND c.convalidated AND c.confdeltype = 'n'$$,
  ARRAY[1::bigint], 'original_exercise_id FK remains validated ON DELETE SET NULL'
);

SELECT results_eq(
  $$SELECT count(*)::bigint FROM pg_catalog.pg_constraint AS c
    JOIN pg_catalog.pg_attribute AS a
      ON a.attrelid = c.conrelid AND c.conkey = ARRAY[a.attnum]::smallint[]
    WHERE c.conrelid = 'public.trainer_hidden_exercises'::regclass
      AND c.confrelid = 'public.exercise_library'::regclass
      AND a.attname = 'exercise_id' AND c.contype = 'f'
      AND c.convalidated AND c.confdeltype = 'c'$$,
  ARRAY[1::bigint], 'hidden exercise FK remains validated ON DELETE CASCADE'
);

SELECT * FROM finish();

ROLLBACK;
