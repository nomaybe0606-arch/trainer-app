/*
  Production qualification summary for migration 20260813120000 (read-only).

  Run the complete statement in the production SQL Editor before any ledger
  repair or migration apply. It performs catalog and data reads only.
*/

WITH expected_policy(tablename, policyname, cmd) AS (
  VALUES
    ('exercise_library'::text,
     'Trainer exercises are private and global exercises are readable'::text,
     'SELECT'::text),
    ('exercise_library', 'Trainer manages own custom exercises', 'ALL'),
    ('workout_templates', 'Templates are own or global', 'SELECT'),
    ('workout_templates', 'Trainer manages own templates', 'ALL'),
    ('workout_template_exercises',
     'Template exercises follow template ownership', 'SELECT'),
    ('workout_template_exercises',
     'Trainer manages own template exercises', 'ALL')
), actual_policy AS (
  SELECT
    policy.tablename::text,
    policy.policyname::text,
    policy.cmd::text,
    policy.permissive,
    policy.roles
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'exercise_library',
      'workout_templates',
      'workout_template_exercises'
    )
), invalid_exercises AS (
  SELECT count(*)::bigint AS invalid_count
  FROM public.exercise_library
  WHERE NOT (
    (trainer_id IS NULL AND is_custom = false)
    OR (trainer_id IS NOT NULL AND is_custom = true)
  )
), invalid_templates AS (
  SELECT count(*)::bigint AS invalid_count
  FROM public.workout_templates
  WHERE NOT (
    (trainer_id IS NULL AND is_global = true)
    OR (
      trainer_id IS NOT NULL
      AND is_global = false
      AND lower(btrim(category)) <> 'global'
    )
  )
), invalid_wte_references AS (
  SELECT count(*)::bigint AS invalid_count
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
  WHERE NOT (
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
        (
          exercise.trainer_id = template.trainer_id
          AND exercise.is_custom = true
        )
        OR (
          exercise.trainer_id IS NULL
          AND exercise.is_custom = false
        )
      )
    )
  )
), unexpected_policy AS (
  SELECT tablename, policyname, cmd
  FROM actual_policy
  EXCEPT
  SELECT tablename, policyname, cmd
  FROM expected_policy
), missing_policy AS (
  SELECT tablename, policyname, cmd
  FROM expected_policy
  EXCEPT
  SELECT tablename, policyname, cmd
  FROM actual_policy
)
SELECT
  'phase_1b_migration_29_production_preflight'::text AS checkpoint,
  invalid_exercises.invalid_count AS invalid_exercise_count,
  invalid_templates.invalid_count AS invalid_template_count,
  invalid_wte_references.invalid_count AS invalid_wte_reference_count,
  (SELECT count(*) FROM actual_policy)::bigint AS target_policy_count,
  (SELECT count(*) FROM unexpected_policy)::bigint AS unexpected_policy_count,
  (SELECT count(*) FROM missing_policy)::bigint AS missing_policy_count,
  invalid_exercises.invalid_count = 0
    AND invalid_templates.invalid_count = 0
    AND invalid_wte_references.invalid_count = 0
    AND (SELECT count(*) FROM actual_policy) = 6
    AND NOT EXISTS (SELECT 1 FROM unexpected_policy)
    AND NOT EXISTS (SELECT 1 FROM missing_policy)
    AND coalesce((
      SELECT bool_and(
        permissive = 'PERMISSIVE'
        AND cardinality(roles) = 1
        AND 'authenticated'::name = ANY(roles)
      )
      FROM actual_policy
    ), false) AS passed
FROM invalid_exercises
CROSS JOIN invalid_templates
CROSS JOIN invalid_wte_references;
