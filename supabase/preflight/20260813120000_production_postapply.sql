/*
  Strictly read-only production verification after migration 20260813120000
  was executed manually in the SQL Editor.

  The expected ledger state remains migrations 1-28 because manual SQL Editor
  execution does not update supabase_migrations.schema_migrations.

  This file contains one SELECT statement and performs no writes.
*/

WITH expected_ledger(version) AS (
  VALUES
    ('20260526000000'::text), ('20260526143855'), ('20260526145349'),
    ('20260526200005'), ('20260527214335'), ('20260606124401'),
    ('20260630120000'), ('20260630123000'), ('20260701090000'),
    ('20260704120000'), ('20260705130000'), ('20260705143000'),
    ('20260705160000'), ('20260706120000'), ('20260706121000'),
    ('20260707190000'), ('20260710160000'), ('20260713120000'),
    ('20260716120000'), ('20260716130000'), ('20260716131000'),
    ('20260718120000'), ('20260723120000'), ('20260729120000'),
    ('20260809120000'), ('20260809150000'), ('20260809170000'),
    ('20260812120000')
), remote_ledger AS (
  SELECT version::text AS version
  FROM supabase_migrations.schema_migrations
), ledger_state AS (
  SELECT
    count(*)::bigint AS object_count,
    pg_catalog.md5(coalesce(string_agg(version, '' ORDER BY version), '')) AS fingerprint,
    min(version) AS first_version,
    max(version) AS last_version,
    coalesce(bool_or(version = '20260813120000'), false) AS migration_29_present,
    NOT EXISTS (
      (SELECT version FROM remote_ledger EXCEPT SELECT version FROM expected_ledger)
      UNION ALL
      (SELECT version FROM expected_ledger EXCEPT SELECT version FROM remote_ledger)
    ) AS exactly_migrations_1_to_28
  FROM remote_ledger
), target_table(tablename) AS (
  VALUES
    ('exercise_library'::text),
    ('workout_templates'),
    ('workout_template_exercises')
), expected_policy(tablename, policyname, cmd) AS (
  VALUES
    ('exercise_library'::text,
     'Authenticated users read own custom and system exercises'::text,
     'SELECT'::text),
    ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
    ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
    ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
    ('workout_templates',
     'Authenticated users read own and system templates', 'SELECT'),
    ('workout_templates', 'Trainers create own private templates', 'INSERT'),
    ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
    ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
    ('workout_template_exercises',
     'Template exercises follow canonical template visibility', 'SELECT'),
    ('workout_template_exercises',
     'Trainers create exercises in own private templates', 'INSERT'),
    ('workout_template_exercises',
     'Trainers update exercises in own private templates', 'UPDATE'),
    ('workout_template_exercises',
     'Trainers delete exercises from own private templates', 'DELETE')
), actual_policy AS (
  SELECT
    policy.tablename::text,
    policy.policyname::text,
    policy.permissive,
    policy.roles,
    policy.cmd::text,
    policy.qual,
    policy.with_check
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (SELECT tablename FROM target_table)
), policy_state AS (
  SELECT
    target.tablename,
    count(actual.policyname)::bigint AS object_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        actual.policyname,
        actual.permissive,
        to_jsonb(actual.roles),
        actual.cmd,
        actual.qual,
        actual.with_check
      )::text),
      '' ORDER BY actual.policyname, actual.cmd
    ) FILTER (WHERE actual.policyname IS NOT NULL), '')) AS fingerprint,
    (SELECT count(*) FROM expected_policy AS expected
      WHERE expected.tablename = target.tablename)::bigint AS expected_count,
    (SELECT count(*) FROM (
      SELECT policyname, cmd FROM actual_policy
      WHERE tablename = target.tablename
      EXCEPT
      SELECT policyname, cmd FROM expected_policy
      WHERE tablename = target.tablename
    ) AS unexpected)::bigint AS unexpected_count,
    (SELECT count(*) FROM (
      SELECT policyname, cmd FROM expected_policy
      WHERE tablename = target.tablename
      EXCEPT
      SELECT policyname, cmd FROM actual_policy
      WHERE tablename = target.tablename
    ) AS missing)::bigint AS missing_count,
    coalesce(bool_and(
      actual.permissive = 'PERMISSIVE'
      AND cardinality(actual.roles) = 1
      AND 'authenticated'::name = ANY(actual.roles)
    ), false) AS all_permissive_authenticated,
    coalesce((
      SELECT relation.relrowsecurity
      FROM pg_catalog.pg_class AS relation
      JOIN pg_catalog.pg_namespace AS namespace
        ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'public'
        AND relation.relname = target.tablename
        AND relation.relkind IN ('r', 'p')
    ), false) AS rls_enabled
  FROM target_table AS target
  LEFT JOIN actual_policy AS actual
    ON actual.tablename = target.tablename
  GROUP BY target.tablename
), reference_state AS (
  SELECT
    template_exercise.id,
    template_exercise.template_id,
    template_exercise.exercise_id,
    CASE
      WHEN template.id IS NULL THEN 'missing_template'
      WHEN exercise.id IS NULL THEN 'missing_exercise'
      WHEN exercise.trainer_id IS NULL AND exercise.is_custom = false
        THEN 'canonical_system'
      WHEN exercise.trainer_id IS NOT NULL
        AND exercise.is_custom = true
        AND exercise.trainer_id = template.trainer_id
        THEN 'own_custom'
      WHEN exercise.trainer_id IS NOT NULL
        AND exercise.is_custom = true
        AND exercise.trainer_id IS DISTINCT FROM template.trainer_id
        THEN 'foreign_custom'
      ELSE 'noncanonical_exercise'
    END AS reference_class,
    (
      (
        template.trainer_id IS NULL
        AND template.is_global = true
        AND exercise.trainer_id IS NULL
        AND exercise.is_custom = false
      )
      OR (
        template.trainer_id IS NOT NULL
        AND template.is_global = false
        AND lower(btrim(template.category)) <> 'global'
        AND (
          (exercise.trainer_id = template.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
      )
    ) IS TRUE AS reference_is_valid
  FROM public.workout_template_exercises AS template_exercise
  LEFT JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
), reference_summary AS (
  SELECT
    count(*)::bigint AS object_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        id, template_id, exercise_id, reference_class, reference_is_valid
      )::text),
      '' ORDER BY id
    ), '')) AS fingerprint,
    count(*) FILTER (WHERE reference_is_valid)::bigint AS valid_count,
    count(*) FILTER (WHERE NOT reference_is_valid)::bigint AS invalid_count,
    count(*) FILTER (WHERE reference_class = 'own_custom')::bigint AS own_custom_count,
    count(*) FILTER (WHERE reference_class = 'canonical_system')::bigint AS canonical_system_count,
    count(*) FILTER (WHERE reference_class = 'foreign_custom')::bigint AS foreign_custom_count,
    count(*) FILTER (WHERE reference_class = 'missing_exercise')::bigint AS missing_exercise_count,
    count(*) FILTER (WHERE reference_class = 'missing_template')::bigint AS missing_template_count,
    count(*) FILTER (WHERE reference_class = 'noncanonical_exercise')::bigint AS noncanonical_exercise_count
  FROM reference_state
), invariant_summary AS (
  SELECT
    (SELECT count(*) FROM public.exercise_library
      WHERE NOT (
        (trainer_id IS NULL AND is_custom = false)
        OR (trainer_id IS NOT NULL AND is_custom = true)
      ))::bigint AS invalid_exercise_count,
    (SELECT count(*) FROM public.workout_templates
      WHERE NOT (
        (trainer_id IS NULL AND is_global = true)
        OR (
          trainer_id IS NOT NULL
          AND is_global = false
          AND lower(btrim(category)) <> 'global'
        )
      ))::bigint AS invalid_template_count
), required_column(table_name, column_name) AS (
  VALUES
    ('exercise_library'::text, 'id'::text),
    ('exercise_library', 'trainer_id'),
    ('exercise_library', 'is_custom'),
    ('workout_templates', 'id'),
    ('workout_templates', 'trainer_id'),
    ('workout_templates', 'client_id'),
    ('workout_templates', 'is_global'),
    ('workout_templates', 'category'),
    ('workout_template_exercises', 'id'),
    ('workout_template_exercises', 'template_id'),
    ('workout_template_exercises', 'exercise_id'),
    ('clients', 'id'),
    ('clients', 'trainer_id')
), dependency_issue(issue) AS (
  SELECT 'missing table public.' || required.table_name
  FROM (VALUES
    ('exercise_library'::text), ('workout_templates'),
    ('workout_template_exercises'), ('clients')
  ) AS required(table_name)
  WHERE to_regclass('public.' || required.table_name) IS NULL

  UNION ALL

  SELECT 'missing column public.' || required.table_name || '.' || required.column_name
  FROM required_column AS required
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = to_regclass('public.' || required.table_name)
      AND attribute.attname = required.column_name
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
  )

  UNION ALL

  SELECT 'RLS disabled on public.' || relation.relname
  FROM pg_catalog.pg_class AS relation
  WHERE relation.oid IN (
    'public.exercise_library'::regclass,
    'public.workout_templates'::regclass,
    'public.workout_template_exercises'::regclass
  )
    AND NOT relation.relrowsecurity

  UNION ALL

  SELECT 'missing or unvalidated FK workout_template_exercises.template_id -> workout_templates.id'
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.workout_template_exercises'::regclass
      AND constraint_row.confrelid = 'public.workout_templates'::regclass
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid)
        LIKE 'FOREIGN KEY (template_id) REFERENCES workout_templates(id)%'
  )

  UNION ALL

  SELECT 'missing or unvalidated FK workout_template_exercises.exercise_id -> exercise_library.id'
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.workout_template_exercises'::regclass
      AND constraint_row.confrelid = 'public.exercise_library'::regclass
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid)
        LIKE 'FOREIGN KEY (exercise_id) REFERENCES exercise_library(id)%'
  )

  UNION ALL

  SELECT 'missing function auth.uid()'
  WHERE to_regprocedure('auth.uid()') IS NULL

  UNION ALL

  SELECT 'missing function public.set_updated_at()'
  WHERE to_regprocedure('public.set_updated_at()') IS NULL

  UNION ALL

  SELECT 'missing, disabled, or miswired trigger public.'
    || expected.table_name || '.' || expected.trigger_name
  FROM (VALUES
    ('exercise_library'::text, 'set_exercise_library_updated_at'::text),
    ('workout_templates', 'set_workout_templates_updated_at'),
    ('workout_template_exercises', 'set_workout_template_exercises_updated_at')
  ) AS expected(table_name, trigger_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    WHERE trigger_row.tgrelid = to_regclass('public.' || expected.table_name)
      AND trigger_row.tgname = expected.trigger_name
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgenabled IN ('O', 'A')
      AND trigger_row.tgfoid = to_regprocedure('public.set_updated_at()')
  )
), dependency_summary AS (
  SELECT
    count(*)::bigint AS issue_count,
    coalesce(jsonb_agg(issue ORDER BY issue), '[]'::jsonb) AS issues
  FROM dependency_issue
), checkpoint_rows AS (
  SELECT
    1 AS checkpoint_order,
    '01_ledger_expected_manual_sql_state'::text AS checkpoint,
    ledger.object_count,
    ledger.fingerprint,
    ledger.object_count = 28
      AND ledger.first_version = '20260526000000'
      AND ledger.last_version = '20260812120000'
      AND NOT ledger.migration_29_present
      AND ledger.exactly_migrations_1_to_28 AS passed,
    jsonb_build_object(
      'first_version', ledger.first_version,
      'last_version', ledger.last_version,
      'migration_29_present', ledger.migration_29_present,
      'exactly_migrations_1_to_28', ledger.exactly_migrations_1_to_28,
      'note', 'Migration 29 absence is expected after manual SQL Editor execution.'
    ) AS details
  FROM ledger_state AS ledger

  UNION ALL

  SELECT
    CASE policy.tablename
      WHEN 'exercise_library' THEN 2
      WHEN 'workout_templates' THEN 3
      ELSE 4
    END,
    CASE policy.tablename
      WHEN 'exercise_library' THEN '02_exercise_library_policies'
      WHEN 'workout_templates' THEN '03_workout_templates_policies'
      ELSE '04_workout_template_exercises_policies'
    END,
    policy.object_count,
    policy.fingerprint,
    policy.object_count = policy.expected_count
      AND policy.unexpected_count = 0
      AND policy.missing_count = 0
      AND policy.all_permissive_authenticated
      AND policy.rls_enabled,
    jsonb_build_object(
      'expected_policy_count', policy.expected_count,
      'unexpected_policy_count', policy.unexpected_count,
      'missing_policy_count', policy.missing_count,
      'all_permissive_authenticated', policy.all_permissive_authenticated,
      'rls_enabled', policy.rls_enabled
    )
  FROM policy_state AS policy

  UNION ALL

  SELECT
    5,
    '05_wte_cross_reference_validation',
    refs.object_count,
    refs.fingerprint,
    refs.invalid_count = 0,
    jsonb_build_object(
      'valid_reference_count', refs.valid_count,
      'invalid_reference_count', refs.invalid_count,
      'own_custom_count', refs.own_custom_count,
      'canonical_system_count', refs.canonical_system_count,
      'foreign_custom_count', refs.foreign_custom_count,
      'missing_exercise_count', refs.missing_exercise_count,
      'missing_template_count', refs.missing_template_count,
      'noncanonical_exercise_count', refs.noncanonical_exercise_count
    )
  FROM reference_summary AS refs

  UNION ALL

  SELECT
    6,
    '06_row_invariants',
    (invariants.invalid_exercise_count + invariants.invalid_template_count),
    pg_catalog.md5(jsonb_build_array(
      invariants.invalid_exercise_count,
      invariants.invalid_template_count
    )::text),
    invariants.invalid_exercise_count = 0
      AND invariants.invalid_template_count = 0,
    jsonb_build_object(
      'invalid_exercise_count', invariants.invalid_exercise_count,
      'invalid_template_count', invariants.invalid_template_count
    )
  FROM invariant_summary AS invariants

  UNION ALL

  SELECT
    7,
    '07_dependencies',
    dependencies.issue_count,
    pg_catalog.md5(dependencies.issues::text),
    dependencies.issue_count = 0,
    jsonb_build_object(
      'dependency_issue_count', dependencies.issue_count,
      'dependency_issues', dependencies.issues
    )
  FROM dependency_summary AS dependencies
)
SELECT
  checkpoint,
  object_count,
  fingerprint,
  passed,
  details
FROM checkpoint_rows
ORDER BY checkpoint_order;
