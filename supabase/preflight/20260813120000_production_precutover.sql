/*
  Strictly read-only production pre-cutover for migration 20260813120000.

  This is one SELECT statement. It does not execute the migration, modify the
  migration ledger, or change schema, data, policies, roles, grants, or ACLs.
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
), ledger_summary AS (
  SELECT
    count(*)::bigint AS remote_count,
    min(version) AS first_remote,
    max(version) AS last_remote,
    bool_or(version = '20260813120000') AS migration_29_present,
    NOT EXISTS (
      (SELECT version FROM remote_ledger EXCEPT SELECT version FROM expected_ledger)
      UNION ALL
      (SELECT version FROM expected_ledger EXCEPT SELECT version FROM remote_ledger)
    ) AS exactly_migrations_1_to_28
  FROM remote_ledger
), reference_classification AS (
  SELECT
    template_exercise.id,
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
    ) IS TRUE AS allowed_after_migration_29
  FROM public.workout_template_exercises AS template_exercise
  LEFT JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
), reference_summary AS (
  SELECT
    count(*)::bigint AS total_count,
    count(*) FILTER (WHERE reference_class = 'own_custom')::bigint AS own_custom_count,
    count(*) FILTER (WHERE reference_class = 'canonical_system')::bigint AS canonical_system_count,
    count(*) FILTER (WHERE reference_class = 'foreign_custom')::bigint AS foreign_custom_count,
    count(*) FILTER (WHERE reference_class = 'missing_exercise')::bigint AS missing_exercise_count,
    count(*) FILTER (WHERE reference_class = 'missing_template')::bigint AS missing_template_count,
    count(*) FILTER (WHERE reference_class = 'noncanonical_exercise')::bigint AS noncanonical_exercise_count,
    count(*) FILTER (WHERE NOT allowed_after_migration_29)::bigint AS invalid_count
  FROM reference_classification
), row_invariant_summary AS (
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
), expected_policy(tablename, policyname, cmd) AS (
  VALUES
    ('exercise_library'::text,
     'Trainer exercises are private and global exercises are readable'::text,
     'SELECT'::text),
    ('exercise_library', 'Trainer manages own custom exercises', 'ALL'),
    ('workout_templates', 'Templates are own or global', 'SELECT'),
    ('workout_templates', 'Trainer manages own templates', 'ALL'),
    ('workout_template_exercises',
     'Template exercises follow template ownership', 'SELECT'),
    ('workout_template_exercises', 'Trainer manages own template exercises', 'ALL')
), target_policy AS (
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
    AND policy.tablename IN (
      'exercise_library',
      'workout_templates',
      'workout_template_exercises'
    )
), policy_fingerprint AS (
  SELECT
    tablename,
    count(*)::bigint AS policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname,
        permissive,
        to_jsonb(roles),
        cmd,
        qual,
        with_check
      )::text),
      '' ORDER BY policyname, cmd
    ), '')) AS fingerprint
  FROM target_policy
  GROUP BY tablename
), policy_summary AS (
  SELECT
    (SELECT count(*) FROM target_policy)::bigint AS total_count,
    (SELECT count(*) FROM (
      SELECT tablename, policyname, cmd FROM target_policy
      EXCEPT
      SELECT tablename, policyname, cmd FROM expected_policy
    ) AS unexpected)::bigint AS unexpected_count,
    (SELECT count(*) FROM (
      SELECT tablename, policyname, cmd FROM expected_policy
      EXCEPT
      SELECT tablename, policyname, cmd FROM target_policy
    ) AS missing)::bigint AS missing_count,
    coalesce((SELECT bool_and(
      permissive = 'PERMISSIVE'
      AND cardinality(roles) = 1
      AND 'authenticated'::name = ANY(roles)
    ) FROM target_policy), false) AS all_permissive_authenticated,
    coalesce((SELECT jsonb_object_agg(
      tablename,
      jsonb_build_object('count', policy_count, 'fingerprint', fingerprint)
      ORDER BY tablename
    ) FROM policy_fingerprint), '{}'::jsonb) AS fingerprints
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
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.workout_template_exercises'::regclass
      AND constraint_row.confrelid = 'public.workout_templates'::regclass
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) LIKE 'FOREIGN KEY (template_id) REFERENCES workout_templates(id)%'
  )

  UNION ALL

  SELECT 'missing or unvalidated FK workout_template_exercises.exercise_id -> exercise_library.id'
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint AS constraint_row
    WHERE constraint_row.conrelid = 'public.workout_template_exercises'::regclass
      AND constraint_row.confrelid = 'public.exercise_library'::regclass
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND pg_catalog.pg_get_constraintdef(constraint_row.oid) LIKE 'FOREIGN KEY (exercise_id) REFERENCES exercise_library(id)%'
  )

  UNION ALL

  SELECT 'missing function auth.uid()'
  WHERE to_regprocedure('auth.uid()') IS NULL

  UNION ALL

  SELECT 'missing function public.set_updated_at()'
  WHERE to_regprocedure('public.set_updated_at()') IS NULL

  UNION ALL

  SELECT 'missing, disabled, or miswired trigger public.' || expected.table_name || '.' || expected.trigger_name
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
)
SELECT
  ledger.remote_count AS remote_migration_count,
  ledger.first_remote AS first_remote_migration,
  ledger.last_remote AS last_remote_migration,
  ledger.migration_29_present,
  ledger.exactly_migrations_1_to_28,
  refs.total_count AS workout_template_exercise_count,
  refs.own_custom_count,
  refs.canonical_system_count,
  refs.foreign_custom_count,
  refs.missing_exercise_count,
  refs.missing_template_count,
  refs.noncanonical_exercise_count,
  refs.invalid_count AS invalid_reference_count,
  invariants.invalid_exercise_count,
  invariants.invalid_template_count,
  policies.total_count AS target_policy_count,
  policies.unexpected_count AS unexpected_policy_count,
  policies.missing_count AS missing_policy_count,
  policies.all_permissive_authenticated,
  policies.fingerprints AS pre_migration_29_policy_fingerprints,
  dependencies.issue_count AS dependency_issue_count,
  dependencies.issues AS dependency_issues,
  (
    ledger.remote_count = 28
    AND ledger.first_remote = '20260526000000'
    AND ledger.last_remote = '20260812120000'
    AND NOT ledger.migration_29_present
    AND ledger.exactly_migrations_1_to_28
    AND refs.invalid_count = 0
    AND invariants.invalid_exercise_count = 0
    AND invariants.invalid_template_count = 0
    AND policies.total_count = 6
    AND policies.unexpected_count = 0
    AND policies.missing_count = 0
    AND policies.all_permissive_authenticated
    AND dependencies.issue_count = 0
  ) AS go
FROM ledger_summary AS ledger
CROSS JOIN reference_summary AS refs
CROSS JOIN row_invariant_summary AS invariants
CROSS JOIN policy_summary AS policies
CROSS JOIN dependency_summary AS dependencies;
