/* Read-only checkpoints for ledger-1-28/manual-29 disposable migration 30. */

WITH expected_policy(tablename, policyname, cmd) AS (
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
    policy.cmd::text,
    policy.permissive,
    policy.roles,
    policy.qual,
    policy.with_check
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'workouts', 'workout_exercises', 'trainer_hidden_exercises'
    )
), policy_diff AS (
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM actual_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM expected_policy
  ) AS unexpected
  UNION ALL
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM expected_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM actual_policy
  ) AS missing
), invalid_reference(item) AS (
  SELECT 'workout_template:' || workout.id::text
  FROM public.workouts AS workout
  WHERE workout.template_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workout_templates AS template
      WHERE template.id = workout.template_id
        AND (
          (template.trainer_id = workout.trainer_id
            AND NOT template.is_global
            AND lower(btrim(template.category)) <> 'global')
          OR (template.trainer_id IS NULL AND template.is_global)
        )
    )
  UNION ALL
  SELECT 'current_exercise:' || workout_exercise.id::text
  FROM public.workout_exercises AS workout_exercise
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.workouts AS workout
    JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.exercise_id
    WHERE workout.id = workout_exercise.workout_id
      AND (
        (exercise.trainer_id = workout.trainer_id AND exercise.is_custom)
        OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
      )
  )
  UNION ALL
  SELECT 'original_exercise:' || workout_exercise.id::text
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.original_exercise_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.original_exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
        )
    )
  UNION ALL
  SELECT 'hidden_exercise:' || hidden.trainer_id::text || '/' || hidden.exercise_id::text
  FROM public.trainer_hidden_exercises AS hidden
  WHERE NOT EXISTS (
    SELECT 1 FROM public.exercise_library AS exercise
    WHERE exercise.id = hidden.exercise_id
      AND (
        (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom)
        OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
      )
  )
), expected_fk(source_table, source_column, target_table, delete_action) AS (
  VALUES
    ('workouts'::text, 'template_id'::text, 'workout_templates'::text, 'n'::"char"),
    ('workout_exercises', 'exercise_id', 'exercise_library', 'r'::"char"),
    ('workout_exercises', 'original_exercise_id', 'exercise_library', 'n'::"char"),
    ('trainer_hidden_exercises', 'exercise_id', 'exercise_library', 'c'::"char")
), fk_state AS (
  SELECT
    expected.source_table,
    expected.source_column,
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
    ) = 1 AS valid
  FROM expected_fk AS expected
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_disposable_ledger_exact_1_to_28'::text AS checkpoint,
    to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
      AND (SELECT count(*) FROM supabase_migrations.schema_migrations) = 28
      AND (SELECT min(version::text) FROM supabase_migrations.schema_migrations)
        = '20260526000000'
      AND (SELECT max(version::text) FROM supabase_migrations.schema_migrations)
        = '20260812120000'
      AND NOT EXISTS (
        WITH expected(version) AS (
          VALUES
      ('20260526000000'::text),
      ('20260526143855'::text),
      ('20260526145349'::text),
      ('20260526200005'::text),
      ('20260527214335'::text),
      ('20260606124401'::text),
      ('20260630120000'::text),
      ('20260630123000'::text),
      ('20260701090000'::text),
      ('20260704120000'::text),
      ('20260705130000'::text),
      ('20260705143000'::text),
      ('20260705160000'::text),
      ('20260706120000'::text),
      ('20260706121000'::text),
      ('20260707190000'::text),
      ('20260710160000'::text),
      ('20260713120000'::text),
      ('20260716120000'::text),
      ('20260716130000'::text),
      ('20260716131000'::text),
      ('20260718120000'::text),
      ('20260723120000'::text),
      ('20260729120000'::text),
      ('20260809120000'::text),
      ('20260809150000'::text),
      ('20260809170000'::text),
      ('20260812120000'::text)
        ), actual AS (
          SELECT version::text AS version
          FROM supabase_migrations.schema_migrations
        )
        (SELECT version FROM actual EXCEPT SELECT version FROM expected)
        UNION ALL
        (SELECT version FROM expected EXCEPT SELECT version FROM actual)
      ) AS passed,
    jsonb_build_object(
      'ledger_count', (SELECT count(*) FROM supabase_migrations.schema_migrations),
      'first_version', (SELECT min(version::text) FROM supabase_migrations.schema_migrations),
      'last_version', (SELECT max(version::text) FROM supabase_migrations.schema_migrations),
      'migration_29_ledger_count', (SELECT count(*)
        FROM supabase_migrations.schema_migrations
        WHERE version::text = '20260813120000'),
      'migration_30_ledger_count', (SELECT count(*)
        FROM supabase_migrations.schema_migrations
        WHERE version::text = '20260904120000'),
      'expected', 'exact migrations 1-28; factual migration 29 is intentionally ledger-absent'
    ) AS details

  UNION ALL

  SELECT
    2,
    '02_candidate_policy_matrix',
    count(*) = 12
      AND NOT EXISTS (SELECT 1 FROM policy_diff)
      AND bool_and(
        permissive = 'PERMISSIVE'
        AND roles = ARRAY['authenticated']::name[]
      ),
    jsonb_build_object(
      'policy_count', count(*),
      'matrix_difference_count', (SELECT count(*) FROM policy_diff),
      'fingerprint', pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          tablename, policyname, permissive, to_jsonb(roles), cmd, qual, with_check
        )::text), '' ORDER BY tablename, policyname
      ), ''))
    )
  FROM actual_policy

  UNION ALL

  SELECT
    3,
    '03_cross_reference_integrity',
    count(*) = 0,
    jsonb_build_object(
      'invalid_reference_count', count(*),
      'invalid_items', coalesce(jsonb_agg(item ORDER BY item), '[]'::jsonb)
    )
  FROM invalid_reference

  UNION ALL

  SELECT
    4,
    '04_fk_actions_unchanged',
    count(*) FILTER (WHERE valid) = 4,
    jsonb_build_object(
      'valid_fk_count', count(*) FILTER (WHERE valid),
      'invalid_fks', coalesce(
        jsonb_agg(source_table || '.' || source_column ORDER BY source_table, source_column)
          FILTER (WHERE NOT valid),
        '[]'::jsonb
      )
    )
  FROM fk_state
)
SELECT checkpoint, passed, details
FROM checkpoint
ORDER BY checkpoint_order;
