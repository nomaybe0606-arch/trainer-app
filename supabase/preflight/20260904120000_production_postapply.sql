/*
  Strictly read-only post-apply verification for migration 20260904120000.

  Export and compare reference fingerprints with the preflight export. The
  migration changes policies only, so every reference fingerprint must match.
*/

WITH target_table(tablename) AS (
  VALUES ('workouts'::text), ('workout_exercises'), ('trainer_hidden_exercises')
), expected_policy(tablename, policyname, cmd) AS (
  VALUES
    ('workouts'::text, 'Trainers read own workouts'::text, 'SELECT'::text),
    ('workouts', 'Trainers create own workouts', 'INSERT'),
    ('workouts', 'Trainers update own workouts', 'UPDATE'),
    ('workouts', 'Trainers delete own workouts', 'DELETE'),
    ('workout_exercises', 'Trainers read exercises in own workouts', 'SELECT'),
    ('workout_exercises', 'Trainers create exercises in own workouts', 'INSERT'),
    ('workout_exercises', 'Trainers update exercises in own workouts', 'UPDATE'),
    ('workout_exercises', 'Trainers delete exercises from own workouts', 'DELETE'),
    ('trainer_hidden_exercises', 'Trainers read own hidden exercises', 'SELECT'),
    ('trainer_hidden_exercises', 'Trainers hide permitted exercises', 'INSERT'),
    ('trainer_hidden_exercises', 'Trainers update own hidden exercises', 'UPDATE'),
    ('trainer_hidden_exercises', 'Trainers unhide own exercises', 'DELETE')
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
        actual.policyname, actual.permissive, to_jsonb(actual.roles),
        actual.cmd, actual.qual, actual.with_check
      )::text),
      '' ORDER BY actual.policyname, actual.cmd
    ) FILTER (WHERE actual.policyname IS NOT NULL), '')) AS fingerprint,
    (SELECT count(*) FROM expected_policy WHERE tablename = target.tablename)::bigint
      AS expected_count,
    (SELECT count(*) FROM (
      SELECT policyname, cmd FROM actual_policy WHERE tablename = target.tablename
      EXCEPT
      SELECT policyname, cmd FROM expected_policy WHERE tablename = target.tablename
    ) AS unexpected)::bigint AS unexpected_count,
    (SELECT count(*) FROM (
      SELECT policyname, cmd FROM expected_policy WHERE tablename = target.tablename
      EXCEPT
      SELECT policyname, cmd FROM actual_policy WHERE tablename = target.tablename
    ) AS missing)::bigint AS missing_count,
    coalesce(bool_and(
      actual.permissive = 'PERMISSIVE'
      AND actual.roles = ARRAY['authenticated']::name[]
    ), false) AS mode_and_role_valid,
    coalesce((
      SELECT relation.relrowsecurity
      FROM pg_catalog.pg_class AS relation
      WHERE relation.oid = to_regclass('public.' || target.tablename)
    ), false) AS rls_enabled
  FROM target_table AS target
  LEFT JOIN actual_policy AS actual USING (tablename)
  GROUP BY target.tablename
), reference_item(item_key, details, valid) AS (
  SELECT
    'workout_template:' || workout.id::text,
    jsonb_build_array(workout.id, workout.template_id),
    workout.template_id IS NULL OR EXISTS (
      SELECT 1
      FROM public.workout_templates AS template
      WHERE template.id = workout.template_id
        AND (
          (
            template.trainer_id = workout.trainer_id
            AND template.is_global = false
            AND lower(btrim(template.category)) <> 'global'
          )
          OR (template.trainer_id IS NULL AND template.is_global = true)
        )
    )
  FROM public.workouts AS workout

  UNION ALL

  SELECT
    'current_exercise:' || workout_exercise.id::text,
    jsonb_build_array(
      workout_exercise.id, workout_exercise.workout_id, workout_exercise.exercise_id
    ),
    EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
  FROM public.workout_exercises AS workout_exercise

  UNION ALL

  SELECT
    'original_exercise:' || workout_exercise.id::text,
    jsonb_build_array(
      workout_exercise.id,
      workout_exercise.workout_id,
      workout_exercise.original_exercise_id
    ),
    workout_exercise.original_exercise_id IS NULL OR EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.original_exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
  FROM public.workout_exercises AS workout_exercise

  UNION ALL

  SELECT
    'hidden_exercise:' || hidden.trainer_id::text || ':' || hidden.exercise_id::text,
    jsonb_build_array(hidden.trainer_id, hidden.exercise_id),
    EXISTS (
      SELECT 1
      FROM public.exercise_library AS exercise
      WHERE exercise.id = hidden.exercise_id
        AND (
          (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
  FROM public.trainer_hidden_exercises AS hidden
), reference_summary AS (
  SELECT
    count(*)::bigint AS object_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(details::text), '' ORDER BY item_key
    ), '')) AS fingerprint,
    count(*) FILTER (WHERE NOT valid)::bigint AS invalid_count,
    coalesce(jsonb_agg(item_key ORDER BY item_key) FILTER (WHERE NOT valid), '[]'::jsonb)
      AS invalid_items
  FROM reference_item
), expected_fk(source_table, source_column, target_table, delete_action) AS (
  VALUES
    ('workouts'::text, 'template_id'::text, 'workout_templates'::text, 'n'::"char"),
    ('workout_exercises', 'exercise_id', 'exercise_library', 'r'::"char"),
    ('workout_exercises', 'original_exercise_id', 'exercise_library', 'n'::"char"),
    ('trainer_hidden_exercises', 'exercise_id', 'exercise_library', 'c'::"char")
), fk_issue(issue) AS (
  SELECT expected.source_table || '.' || expected.source_column
  FROM expected_fk AS expected
  WHERE NOT (
    (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    JOIN pg_catalog.pg_attribute AS target_attribute
      ON target_attribute.attrelid = constraint_row.confrelid
     AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid = to_regclass('public.' || expected.source_table)
      AND source_attribute.attname = expected.source_column
      AND constraint_row.confrelid = to_regclass('public.' || expected.target_table)
      AND target_attribute.attname = 'id'
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND constraint_row.confdeltype = expected.delete_action
    ) = 1
    AND (
      SELECT count(*)
      FROM pg_catalog.pg_constraint AS constraint_row
      JOIN pg_catalog.pg_attribute AS source_attribute
        ON source_attribute.attrelid = constraint_row.conrelid
       AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
      WHERE constraint_row.conrelid = to_regclass('public.' || expected.source_table)
        AND source_attribute.attname = expected.source_column
        AND constraint_row.contype = 'f'
    ) = 1
  )
), nullability_issue(issue) AS (
  SELECT required.table_name || '.' || required.column_name
  FROM (VALUES
    ('workouts'::text, 'template_id'::text, false),
    ('workout_exercises', 'exercise_id', true),
    ('workout_exercises', 'original_exercise_id', false),
    ('trainer_hidden_exercises', 'exercise_id', true)
  ) AS required(table_name, column_name, not_null)
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = to_regclass('public.' || required.table_name)
      AND attribute.attname = required.column_name
      AND attribute.atttypid = 'uuid'::regtype
      AND attribute.attnotnull = required.not_null
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
  )
), out_of_scope_state AS (
  SELECT
    (SELECT count(*) FROM pg_catalog.pg_policies
      WHERE schemaname = 'public' AND tablename = 'exercise_library')::bigint
      AS exercise_policy_count,
    (SELECT count(*) FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.exercise_library'::regclass AND NOT tgisinternal)::bigint
      AS exercise_trigger_count,
    (SELECT count(*) FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'public.exercise_library'::regclass
        AND NOT tgisinternal
        AND tgname = 'set_exercise_library_updated_at'
        AND tgfoid = to_regprocedure('public.set_updated_at()'))::bigint
      AS expected_update_trigger_count,
    (SELECT count(*) FROM pg_catalog.pg_constraint AS constraint_row
      JOIN pg_catalog.pg_attribute AS attribute
        ON attribute.attrelid = constraint_row.conrelid
       AND constraint_row.conkey = ARRAY[attribute.attnum]::smallint[]
      WHERE constraint_row.conrelid = 'public.exercise_library'::regclass
        AND attribute.attname = 'similar_exercise_id'
        AND constraint_row.contype = 'f'
        AND constraint_row.convalidated
        AND constraint_row.confrelid = 'public.exercise_library'::regclass
        AND constraint_row.confdeltype = 'n')::bigint AS similarity_fk_count
), checkpoint_rows AS (
  SELECT
    CASE policy.tablename
      WHEN 'workouts' THEN 1
      WHEN 'workout_exercises' THEN 2
      ELSE 3
    END AS checkpoint_order,
    CASE policy.tablename
      WHEN 'workouts' THEN '01_workouts_policies'
      WHEN 'workout_exercises' THEN '02_workout_exercises_policies'
      ELSE '03_hidden_exercises_policies'
    END::text AS checkpoint,
    policy.object_count,
    policy.fingerprint,
    policy.object_count = policy.expected_count
      AND policy.unexpected_count = 0
      AND policy.missing_count = 0
      AND policy.mode_and_role_valid
      AND policy.rls_enabled AS passed,
    jsonb_build_object(
      'expected_policy_count', policy.expected_count,
      'unexpected_policy_count', policy.unexpected_count,
      'missing_policy_count', policy.missing_count,
      'mode_and_role_valid', policy.mode_and_role_valid,
      'rls_enabled', policy.rls_enabled
    ) AS details
  FROM policy_state AS policy

  UNION ALL

  SELECT
    4,
    '04_cross_reference_integrity',
    refs.object_count,
    refs.fingerprint,
    refs.invalid_count = 0,
    jsonb_build_object(
      'invalid_reference_count', refs.invalid_count,
      'invalid_items', refs.invalid_items,
      'fingerprint_requirement', 'must equal the exported pre-apply reference fingerprint'
    )
  FROM reference_summary AS refs

  UNION ALL

  SELECT
    5,
    '05_fk_actions_and_nullability',
    ((SELECT count(*) FROM fk_issue) + (SELECT count(*) FROM nullability_issue))::bigint,
    pg_catalog.md5(jsonb_build_array(
      coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM fk_issue), '[]'::jsonb),
      coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM nullability_issue), '[]'::jsonb)
    )::text),
    NOT EXISTS (SELECT 1 FROM fk_issue)
      AND NOT EXISTS (SELECT 1 FROM nullability_issue),
    jsonb_build_object(
      'fk_issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM fk_issue), '[]'::jsonb),
      'nullability_issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM nullability_issue), '[]'::jsonb)
    )

  UNION ALL

  SELECT
    6,
    '06_similar_exercise_out_of_scope',
    scope.exercise_trigger_count,
    pg_catalog.md5(jsonb_build_array(
      scope.exercise_policy_count,
      scope.exercise_trigger_count,
      scope.expected_update_trigger_count,
      scope.similarity_fk_count
    )::text),
    scope.exercise_policy_count = 4
      AND scope.exercise_trigger_count = 1
      AND scope.expected_update_trigger_count = 1
      AND scope.similarity_fk_count = 1,
    jsonb_build_object(
      'exercise_policy_count', scope.exercise_policy_count,
      'exercise_trigger_count', scope.exercise_trigger_count,
      'expected_update_trigger_count', scope.expected_update_trigger_count,
      'similarity_set_null_fk_count', scope.similarity_fk_count,
      'expected_change', 'none'
    )
  FROM out_of_scope_state AS scope
)
SELECT checkpoint, object_count, fingerprint, passed, details
FROM checkpoint_rows
ORDER BY checkpoint_order;
