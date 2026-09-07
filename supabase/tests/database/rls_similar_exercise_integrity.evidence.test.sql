/*
  AUTO-GENERATED evidence-safe SQL Editor harness. DO NOT EDIT.
  Source: supabase/tests/database/rls_similar_exercise_integrity.test.sql
  Frozen source SHA-256: 48a199afb720f173ecabcdfd09b684fd5749d5d18cb9a49a75ba4222a0b9c615
  Unchanged candidate SHA-256: ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e
  Assertion semantics are unchanged; TAP text is captured and aggregated.
*/

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

CREATE TEMP TABLE phase1c_migration_31_tap_output (
  tap_line text NOT NULL
) ON COMMIT DROP;

GRANT INSERT ON TABLE pg_temp.phase1c_migration_31_tap_output
  TO authenticated, anon;

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT plan(44);

/*
  Migration-31 disposable runtime qualification. All fixture writes roll back.
  Run only after applying 20260904130000 to an approved disposable database.
*/

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT count(*)::bigint
   FROM public.exercise_library
   WHERE id::text LIKE 'c1310000-%'),
  0::bigint,
  'Migration-31 fixture namespace is clean before the run'
);

INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('c1310000-0000-4000-8000-000000000001', 'phase1c-31-a@coachflow.test', '{}'::jsonb),
  ('c1310000-0000-4000-8000-000000000002', 'phase1c-31-b@coachflow.test', '{}'::jsonb);

INSERT INTO public.exercise_library
  (id, trainer_id, name, is_custom, is_archived)
VALUES
  ('c1310000-1000-4000-8000-000000000001', NULL,
   'Migration 31 canonical A', false, false),
  ('c1310000-1000-4000-8000-000000000002', NULL,
   'Migration 31 canonical B', false, false),
  ('c1310000-1000-4000-8000-000000000003', NULL,
   'Migration 31 archived canonical', false, true),
  ('c1310000-1000-4000-8000-000000000004',
   'c1310000-0000-4000-8000-000000000001',
   'Migration 31 custom target A', true, false),
  ('c1310000-1000-4000-8000-000000000005',
   'c1310000-0000-4000-8000-000000000002',
   'Migration 31 custom target B', true, false);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1310000-0000-4000-8000-000000000001';
SET LOCAL request.jwt.claims =
  '{"sub":"c1310000-0000-4000-8000-000000000001","role":"authenticated"}';

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(auth.uid(), 'c1310000-0000-4000-8000-000000000001'::uuid,
  'JWT context is trainer A');

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT lives_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-2000-4000-8000-000000000001',
            'c1310000-0000-4000-8000-000000000001',
            'Custom to active canonical', true,
            'c1310000-1000-4000-8000-000000000001')$$,
  'Trainer custom source can reference an active canonical target'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT lives_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-2000-4000-8000-000000000002',
            'c1310000-0000-4000-8000-000000000001',
            'Custom to archived canonical', true,
            'c1310000-1000-4000-8000-000000000003')$$,
  'Trainer custom source can reference an archived canonical target'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT lives_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-2000-4000-8000-000000000003',
            'c1310000-0000-4000-8000-000000000001',
            'Custom nullable source', true, NULL)$$,
  'Trainer custom source can keep a NULL target'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT lives_ok(
  $$UPDATE public.exercise_library
    SET similar_exercise_id = 'c1310000-1000-4000-8000-000000000002'
    WHERE id = 'c1310000-2000-4000-8000-000000000001'$$,
  'A valid reference can move from canonical target A to B'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT lives_ok(
  $$UPDATE public.exercise_library
    SET similar_exercise_id = NULL
    WHERE id = 'c1310000-2000-4000-8000-000000000002'$$,
  'A valid reference can be cleared to NULL'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-2000-4000-8000-000000000004',
            'c1310000-0000-4000-8000-000000000001',
            'Own custom target denied', true,
            'c1310000-1000-4000-8000-000000000004')$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'Own custom target is rejected with the generic integrity error'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-2000-4000-8000-000000000005',
            'c1310000-0000-4000-8000-000000000001',
            'Foreign custom target denied', true,
            'c1310000-1000-4000-8000-000000000005')$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'Foreign custom target is rejected without an ownership oracle'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-2000-4000-8000-000000000006',
            'c1310000-0000-4000-8000-000000000001',
            'Missing target denied', true,
            'c1310000-1000-4000-8000-000000000099')$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'Missing target receives the same generic integrity error'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-2000-4000-8000-000000000007',
            'c1310000-0000-4000-8000-000000000001',
            'Self target denied', true,
            'c1310000-2000-4000-8000-000000000007')$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'Self reference is rejected explicitly'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$UPDATE public.exercise_library
    SET similar_exercise_id = 'c1310000-1000-4000-8000-000000000004'
    WHERE id = 'c1310000-2000-4000-8000-000000000001'$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'A valid reference cannot be updated to an own custom target'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$UPDATE public.exercise_library
    SET similar_exercise_id = 'c1310000-1000-4000-8000-000000000005'
    WHERE id = 'c1310000-2000-4000-8000-000000000001'$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'A valid reference cannot be updated to a foreign custom target'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$UPDATE public.exercise_library
    SET similar_exercise_id = 'c1310000-1000-4000-8000-000000000099'
    WHERE id = 'c1310000-2000-4000-8000-000000000001'$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'A valid reference cannot be updated to a missing target'
);

RESET ROLE;

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-3000-4000-8000-000000000001', NULL,
            'Canonical source to canonical', false,
            'c1310000-1000-4000-8000-000000000001')$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'Privileged canonical source cannot reference a canonical target'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (id, trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-3000-4000-8000-000000000002', NULL,
            'Canonical source to custom', false,
            'c1310000-1000-4000-8000-000000000004')$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'Privileged canonical source cannot reference a custom target'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$UPDATE public.exercise_library
    SET trainer_id = NULL, is_custom = false
    WHERE id = 'c1310000-2000-4000-8000-000000000001'$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'A valid source cannot be reclassified into an invalid source state'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$UPDATE public.exercise_library
    SET trainer_id = 'c1310000-0000-4000-8000-000000000001', is_custom = true
    WHERE id = 'c1310000-1000-4000-8000-000000000002'$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'A referenced canonical target cannot become trainer-owned custom'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$UPDATE public.exercise_library
    SET is_custom = true
    WHERE id = 'c1310000-1000-4000-8000-000000000002'$$,
  '23514', 'Similar exercise relationship violates canonical target integrity',
  'A referenced canonical target cannot become noncanonical'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT lives_ok(
  $$DELETE FROM public.exercise_library
    WHERE id = 'c1310000-1000-4000-8000-000000000002'$$,
  'Deleting a canonical target preserves FK ON DELETE SET NULL behavior'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT similar_exercise_id
   FROM public.exercise_library
   WHERE id = 'c1310000-2000-4000-8000-000000000001'),
  NULL::uuid,
  'Deleting canonical target B clears the source reference'
);

SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = 'c1310000-0000-4000-8000-000000000002';
SET LOCAL request.jwt.claims =
  '{"sub":"c1310000-0000-4000-8000-000000000002","role":"authenticated"}';

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT results_eq(
  $$WITH changed AS (
      UPDATE public.exercise_library
      SET similar_exercise_id = 'c1310000-1000-4000-8000-000000000001'
      WHERE id = 'c1310000-2000-4000-8000-000000000003'
      RETURNING 1
    ) SELECT count(*)::bigint FROM changed$$,
  ARRAY[0::bigint],
  'Trainer B cannot update trainer A source row'
);

SET LOCAL ROLE anon;
SET LOCAL request.jwt.claim.sub = '';
SET LOCAL request.jwt.claims = '{"role":"anon"}';

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT throws_ok(
  $$INSERT INTO public.exercise_library
      (trainer_id, name, is_custom, similar_exercise_id)
    VALUES ('c1310000-0000-4000-8000-000000000001',
            'Anonymous source', true,
            'c1310000-1000-4000-8000-000000000001')$$,
  '42501', NULL,
  'Anonymous source INSERT remains denied by migration-29 RLS'
);

RESET ROLE;

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS procedure_row
    WHERE procedure_row.oid =
      to_regprocedure('public.validate_exercise_similarity_target()')
      AND procedure_row.prosecdef
  ),
  'Validator is SECURITY DEFINER'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS procedure_row
    WHERE procedure_row.oid =
      to_regprocedure('public.validate_exercise_similarity_target()')
      AND procedure_row.proconfig = ARRAY['search_path=pg_catalog']::text[]
  ),
  'Validator has the fixed pg_catalog-only search_path'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS procedure_row
    JOIN pg_catalog.pg_class AS relation
      ON relation.oid = 'public.exercise_library'::regclass
    JOIN pg_catalog.pg_roles AS owner_role
      ON owner_role.oid = procedure_row.proowner
    WHERE procedure_row.oid =
      to_regprocedure('public.validate_exercise_similarity_target()')
      AND (
        owner_role.rolsuper OR owner_role.rolbypassrls
        OR procedure_row.proowner = relation.relowner
      )
  ),
  'Validator owner can inspect targets independently of caller RLS'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS procedure_row
    CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(
      procedure_row.proacl,
      pg_catalog.acldefault('f', procedure_row.proowner)
    )) AS privilege_row
    WHERE procedure_row.oid =
      to_regprocedure('public.validate_exercise_similarity_target()')
      AND privilege_row.privilege_type = 'EXECUTE'
      AND privilege_row.grantee = 0
  ),
  'PUBLIC has no EXECUTE privilege on the validator'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT ok(
  NOT pg_catalog.has_function_privilege(
    'anon', 'public.validate_exercise_similarity_target()', 'EXECUTE'
  ),
  'anon has no EXECUTE privilege on the validator'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT ok(
  NOT pg_catalog.has_function_privilege(
    'authenticated', 'public.validate_exercise_similarity_target()', 'EXECUTE'
  ),
  'authenticated has no EXECUTE privilege on the validator'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT count(*)::bigint
   FROM pg_catalog.pg_trigger AS trigger_row
   WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
     AND NOT trigger_row.tgisinternal
     AND trigger_row.tgname = 'validate_exercise_similarity_target'
     AND trigger_row.tgfoid =
       to_regprocedure('public.validate_exercise_similarity_target()')),
  1::bigint,
  'Exactly one validator trigger invokes the hardened function'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT matches(
  (SELECT pg_catalog.pg_get_triggerdef(trigger_row.oid, true)
   FROM pg_catalog.pg_trigger AS trigger_row
   WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
     AND trigger_row.tgname = 'validate_exercise_similarity_target'),
  'BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom, similar_exercise_id',
  'Trigger covers INSERT and only relevant UPDATE columns'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT count(*)::bigint
   FROM pg_catalog.pg_trigger AS trigger_row
   WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
     AND NOT trigger_row.tgisinternal),
  2::bigint,
  'Only updated-at and migration-31 validation triggers exist'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgname = 'set_exercise_library_updated_at'
      AND trigger_row.tgfoid = to_regprocedure('public.set_updated_at()')
  ),
  'The pre-existing updated-at trigger remains intact'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT count(*)::bigint
   FROM pg_catalog.pg_constraint AS constraint_row
   JOIN pg_catalog.pg_attribute AS source_attribute
     ON source_attribute.attrelid = constraint_row.conrelid
    AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
   WHERE constraint_row.conrelid = 'public.exercise_library'::regclass
     AND source_attribute.attname = 'similar_exercise_id'
     AND constraint_row.confrelid = 'public.exercise_library'::regclass
     AND constraint_row.contype = 'f'
     AND constraint_row.convalidated
     AND NOT constraint_row.condeferrable
     AND constraint_row.confdeltype = 'n'
     AND constraint_row.confupdtype = 'a'),
  1::bigint,
  'Similarity FK remains validated, immediate, SET NULL/NO ACTION'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.exercise_library'::regclass
      AND attribute.attname = 'similar_exercise_id'
      AND attribute.atttypid = 'uuid'::regtype
      AND NOT attribute.attnotnull
      AND NOT attribute.atthasdef
  ),
  'Similarity column remains nullable uuid without a default'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT count(*)::bigint
   FROM pg_catalog.pg_indexes AS index_row
   WHERE index_row.schemaname = 'public'
     AND index_row.tablename = 'exercise_library'
     AND index_row.indexname = 'exercise_library_similar_exercise_idx'
     AND index_row.indexdef ILIKE '%(trainer_id, similar_exercise_id)%'
     AND index_row.indexdef ILIKE
       '%WHERE%is_custom%true%similar_exercise_id IS NOT NULL%'),
  1::bigint,
  'Existing similarity index definition remains intact'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT count(*)::bigint
   FROM pg_catalog.pg_policies AS policy
   WHERE policy.schemaname = 'public'
     AND policy.tablename = 'exercise_library'
     AND policy.permissive = 'PERMISSIVE'
     AND policy.roles = ARRAY['authenticated']::name[]),
  4::bigint,
  'Migration-29 exercise policy matrix remains intact'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.policyname, policy.permissive, to_jsonb(policy.roles),
        policy.cmd, policy.qual, policy.with_check
      )::text), '' ORDER BY policy.policyname, policy.cmd
    ), ''))
   FROM pg_catalog.pg_policies AS policy
   WHERE policy.schemaname = 'public'
     AND policy.tablename = 'exercise_library'),
  'ba1c89f91824395a74e270bc98c324b5'::text,
  'Migration-29 exercise policy fingerprint is unchanged'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT count(*)::bigint
   FROM pg_catalog.pg_policies AS policy
   WHERE policy.schemaname = 'public'
     AND policy.tablename IN (
       'workout_templates', 'workout_template_exercises'
     )),
  8::bigint,
  'Remaining migration-29 template/WTE policy count is unchanged'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.policyname, policy.permissive, to_jsonb(policy.roles),
        policy.cmd, policy.qual, policy.with_check
      )::text), '' ORDER BY policy.policyname, policy.cmd
    ), ''))
   FROM pg_catalog.pg_policies AS policy
   WHERE policy.schemaname = 'public'
     AND policy.tablename = 'workout_template_exercises'),
  '2de29b956c96d994fdd93e8a06806033'::text,
  'Migration-29 WTE policy fingerprint is unchanged'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT count(*)::bigint
   FROM pg_catalog.pg_policies AS policy
   WHERE policy.schemaname = 'public'
     AND policy.tablename IN (
       'workouts', 'workout_exercises', 'trainer_hidden_exercises'
     )),
  12::bigint,
  'Migration-30 command-specific policy count is unchanged'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (SELECT pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.tablename, policy.policyname, policy.permissive,
        to_jsonb(policy.roles), policy.cmd, policy.qual, policy.with_check
      )::text), '' ORDER BY policy.tablename, policy.policyname
    ), ''))
   FROM pg_catalog.pg_policies AS policy
   WHERE policy.schemaname = 'public'
     AND policy.tablename IN (
       'workouts', 'workout_exercises', 'trainer_hidden_exercises'
     )),
  'ea0184ded73e8ffc416946ef82e27d28'::text,
  'Migration-30 policy fingerprint is unchanged'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (WITH reference_state AS (
    SELECT template_exercise.id
    FROM public.workout_template_exercises AS template_exercise
    LEFT JOIN public.workout_templates AS template
      ON template.id = template_exercise.template_id
    LEFT JOIN public.exercise_library AS exercise
      ON exercise.id = template_exercise.exercise_id
    WHERE NOT (
      (template.trainer_id IS NULL AND template.is_global
       AND exercise.trainer_id IS NULL AND NOT exercise.is_custom)
      OR
      (template.trainer_id IS NOT NULL AND NOT template.is_global
       AND lower(btrim(template.category)) <> 'global'
       AND (
         (exercise.trainer_id = template.trainer_id AND exercise.is_custom)
         OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
       ))
    )
  ) SELECT count(*)::bigint FROM reference_state),
  0::bigint,
  'Migration-29 WTE reference invariant remains intact'
);

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT is(
  (WITH invalid_reference AS (
    SELECT source.id
    FROM public.exercise_library AS source
    LEFT JOIN public.exercise_library AS target
      ON target.id = source.similar_exercise_id
    WHERE source.similar_exercise_id IS NOT NULL
      AND NOT (
        source.trainer_id IS NOT NULL AND source.is_custom
        AND source.similar_exercise_id IS DISTINCT FROM source.id
        AND target.trainer_id IS NULL AND NOT target.is_custom
      )
  ) SELECT count(*)::bigint FROM invalid_reference),
  0::bigint,
  'All committed-state similarity relationships satisfy migration 31'
);

RESET ROLE;

INSERT INTO pg_temp.phase1c_migration_31_tap_output (tap_line)
SELECT * FROM finish();

WITH expanded_output AS (
  SELECT
    split.line_order,
    btrim(split.line) AS line
  FROM pg_temp.phase1c_migration_31_tap_output AS captured
  CROSS JOIN LATERAL pg_catalog.regexp_split_to_table(
    captured.tap_line, E'\\r?\\n'
  ) WITH ORDINALITY AS split(line, line_order)
), plan_state AS (
  SELECT max(substring(line FROM '^1\.\.(\d+)$')::integer)
    AS planned_assertions
  FROM expanded_output
  WHERE line ~ '^1\.\.\d+$'
), assertion_state AS (
  SELECT
    count(*) FILTER (WHERE line ~ '^ok\s+\d+(?:\s|$)')::bigint
      AS passed_assertions,
    count(*) FILTER (WHERE line ~ '^not ok\s+\d+(?:\s|$)')::bigint
      AS failed_assertions,
    count(*) FILTER (WHERE line ~ '^not ok\s+\d+(?:\s|$)')::bigint
      AS not_ok_assertions,
    count(DISTINCT substring(
      line FROM '^(?:not )?ok\s+(\d+)'
    )::integer)::bigint AS distinct_assertion_numbers,
    min(substring(line FROM '^(?:not )?ok\s+(\d+)')::integer)
      AS first_assertion_number,
    max(substring(line FROM '^(?:not )?ok\s+(\d+)')::integer)
      AS last_assertion_number
  FROM expanded_output
  WHERE line ~ '^(?:not )?ok\s+\d+(?:\s|$)'
), diagnostic_state AS (
  SELECT
    count(*)::bigint AS diagnostics_count,
    coalesce(
      jsonb_agg(line ORDER BY line, line_order),
      '[]'::jsonb
    ) AS diagnostics
  FROM expanded_output
  WHERE line <> ''
    AND line !~ '^1\.\.\d+$'
    AND line !~ '^(?:not )?ok\s+\d+(?:\s|$)'
)
SELECT
  plan.planned_assertions,
  assertions.passed_assertions,
  assertions.failed_assertions,
  assertions.not_ok_assertions,
  diagnostics.diagnostics_count,
  (
    plan.planned_assertions = 44
    AND assertions.passed_assertions = 44
    AND assertions.failed_assertions = 0
    AND assertions.not_ok_assertions = 0
    AND assertions.distinct_assertion_numbers = 44
    AND assertions.first_assertion_number = 1
    AND assertions.last_assertion_number = 44
    AND diagnostics.diagnostics_count = 0
  ) AS passed,
  diagnostics.diagnostics
FROM plan_state AS plan
CROSS JOIN assertion_state AS assertions
CROSS JOIN diagnostic_state AS diagnostics;

ROLLBACK;
