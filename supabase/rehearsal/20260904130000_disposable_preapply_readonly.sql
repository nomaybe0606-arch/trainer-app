/*
  Migration 31 disposable STEP 1: evidence-safe preapply inspection.

  Run manually only in the Supabase SQL Editor for disposable project
  wawvjwniavdmnzyozlbj after verifying the Dashboard project identity.

  This is one read-only SELECT. It performs no DML, DDL, ledger mutation, or
  user-defined function invocation. Ledger state and factual schema state are
  evaluated independently.
*/

WITH expected_ledger(version, ordinal) AS (
  VALUES
    ('20260526000000'::text, 1), ('20260526143855', 2),
    ('20260526145349', 3), ('20260526200005', 4),
    ('20260527214335', 5), ('20260606124401', 6),
    ('20260630120000', 7), ('20260630123000', 8),
    ('20260701090000', 9), ('20260704120000', 10),
    ('20260705130000', 11), ('20260705143000', 12),
    ('20260705160000', 13), ('20260706120000', 14),
    ('20260706121000', 15), ('20260707190000', 16),
    ('20260710160000', 17), ('20260713120000', 18),
    ('20260716120000', 19), ('20260716130000', 20),
    ('20260716131000', 21), ('20260718120000', 22),
    ('20260723120000', 23), ('20260729120000', 24),
    ('20260809120000', 25), ('20260809150000', 26),
    ('20260809170000', 27), ('20260812120000', 28),
    ('20260813120000', 29), ('20260904120000', 30)
), remote_ledger AS (
  SELECT migration.version::text AS version
  FROM supabase_migrations.schema_migrations AS migration
), ledger_state AS (
  SELECT
    count(*)::bigint AS ledger_count,
    min(version) AS first_version,
    max(version) AS last_version,
    coalesce(array_agg(version ORDER BY version), ARRAY[]::text[]) AS versions
  FROM remote_ledger
), expected_prefix AS (
  SELECT
    prefix_length,
    array_agg(expected.version ORDER BY expected.ordinal)
      FILTER (WHERE expected.ordinal <= prefix_length) AS versions
  FROM (VALUES (28), (29), (30)) AS prefix(prefix_length)
  CROSS JOIN expected_ledger AS expected
  GROUP BY prefix_length
), ledger_classification AS (
  SELECT
    ledger.*,
    coalesce((
      SELECT prefix.prefix_length
      FROM expected_prefix AS prefix
      WHERE prefix.versions = ledger.versions
    ), 0) AS exact_prefix_length,
    (SELECT count(*) FROM remote_ledger
      WHERE version = '20260904130000')::bigint AS migration_31_count
  FROM ledger_state AS ledger
), expected_migration_29_policy(tablename, policyname, cmd) AS (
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
), actual_migration_29_policy AS (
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
      'exercise_library', 'workout_templates',
      'workout_template_exercises'
    )
), migration_29_policy_difference AS (
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM actual_migration_29_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM expected_migration_29_policy
  ) AS unexpected
  UNION ALL
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM expected_migration_29_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM actual_migration_29_policy
  ) AS missing
), migration_29_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    coalesce(bool_and(
      permissive = 'PERMISSIVE'
      AND roles = ARRAY['authenticated']::name[]
    ), false) AS modes_valid,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text), '' ORDER BY policyname, cmd
    ) FILTER (WHERE tablename = 'exercise_library'), ''))
      AS exercise_fingerprint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policyname, permissive, to_jsonb(roles), cmd, qual, with_check
      )::text), '' ORDER BY policyname, cmd
    ) FILTER (WHERE tablename = 'workout_template_exercises'), ''))
      AS wte_fingerprint
  FROM actual_migration_29_policy
), wte_reference_state AS (
  SELECT
    template_exercise.id,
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
          (exercise.trainer_id = template.trainer_id
            AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
      )
    ) IS TRUE AS valid
  FROM public.workout_template_exercises AS template_exercise
  LEFT JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
), expected_migration_30_policy(tablename, policyname, cmd) AS (
  VALUES
    ('workouts'::text, 'Trainers read own workouts'::text, 'SELECT'::text),
    ('workouts', 'Trainers create own workouts', 'INSERT'),
    ('workouts', 'Trainers update own workouts', 'UPDATE'),
    ('workouts', 'Trainers delete own workouts', 'DELETE'),
    ('workout_exercises',
     'Trainers read exercises in own workouts', 'SELECT'),
    ('workout_exercises',
     'Trainers create exercises in own workouts', 'INSERT'),
    ('workout_exercises',
     'Trainers update exercises in own workouts', 'UPDATE'),
    ('workout_exercises',
     'Trainers delete exercises from own workouts', 'DELETE'),
    ('trainer_hidden_exercises',
     'Trainers read own hidden exercises', 'SELECT'),
    ('trainer_hidden_exercises',
     'Trainers hide permitted exercises', 'INSERT'),
    ('trainer_hidden_exercises',
     'Trainers update own hidden exercises', 'UPDATE'),
    ('trainer_hidden_exercises',
     'Trainers unhide own exercises', 'DELETE')
), actual_migration_30_policy AS (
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
), migration_30_policy_difference AS (
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM actual_migration_30_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM expected_migration_30_policy
  ) AS unexpected
  UNION ALL
  SELECT tablename, policyname, cmd
  FROM (
    SELECT tablename, policyname, cmd FROM expected_migration_30_policy
    EXCEPT
    SELECT tablename, policyname, cmd FROM actual_migration_30_policy
  ) AS missing
), migration_30_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    coalesce(bool_and(
      permissive = 'PERMISSIVE'
      AND roles = ARRAY['authenticated']::name[]
    ), false) AS modes_valid,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        tablename, policyname, permissive, to_jsonb(roles),
        cmd, qual, with_check
      )::text), '' ORDER BY tablename, policyname
    ), '')) AS fingerprint
  FROM actual_migration_30_policy
), expected_migration_30_fk(
  source_table, source_column, target_table, delete_action
) AS (
  VALUES
    ('workouts'::text, 'template_id'::text,
     'workout_templates'::text, 'n'::"char"),
    ('workout_exercises', 'exercise_id', 'exercise_library', 'r'::"char"),
    ('workout_exercises', 'original_exercise_id',
     'exercise_library', 'n'::"char"),
    ('trainer_hidden_exercises', 'exercise_id',
     'exercise_library', 'c'::"char")
), migration_30_fk_issue AS (
  SELECT format('%s.%s', expected.source_table, expected.source_column) AS item
  FROM expected_migration_30_fk AS expected
  WHERE (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    JOIN pg_catalog.pg_attribute AS target_attribute
      ON target_attribute.attrelid = constraint_row.confrelid
     AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid =
        to_regclass('public.' || expected.source_table)
      AND source_attribute.attname = expected.source_column
      AND constraint_row.confrelid =
        to_regclass('public.' || expected.target_table)
      AND target_attribute.attname = 'id'
      AND constraint_row.contype = 'f'
      AND constraint_row.convalidated
      AND NOT constraint_row.condeferrable
      AND NOT constraint_row.condeferred
      AND constraint_row.confdeltype = expected.delete_action
      AND constraint_row.confupdtype = 'a'
  ) <> 1 OR (
    SELECT count(*)
    FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid = constraint_row.conrelid
     AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid =
        to_regclass('public.' || expected.source_table)
      AND source_attribute.attname = expected.source_column
      AND constraint_row.contype = 'f'
  ) <> 1
), migration_30_invalid_reference AS (
  SELECT 'workouts.template_id'::text AS path
  FROM public.workouts AS workout
  WHERE workout.template_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workout_templates AS template
      WHERE template.id = workout.template_id
        AND (
          (template.trainer_id = workout.trainer_id
            AND template.is_global = false
            AND lower(btrim(template.category)) <> 'global')
          OR (template.trainer_id IS NULL AND template.is_global = true)
        )
    )
  UNION ALL
  SELECT 'workout_exercises.exercise_id'
  FROM public.workout_exercises AS workout_exercise
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workouts AS workout
    JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.exercise_id
    WHERE workout.id = workout_exercise.workout_id
      AND (
        (exercise.trainer_id = workout.trainer_id
          AND exercise.is_custom = true)
        OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      )
  )
  UNION ALL
  SELECT 'workout_exercises.original_exercise_id'
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.original_exercise_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.original_exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id
            AND exercise.is_custom = true)
          OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
        )
    )
  UNION ALL
  SELECT 'trainer_hidden_exercises.exercise_id'
  FROM public.trainer_hidden_exercises AS hidden
  WHERE NOT EXISTS (
    SELECT 1 FROM public.exercise_library AS exercise
    WHERE exercise.id = hidden.exercise_id
      AND (
        (exercise.trainer_id = hidden.trainer_id
          AND exercise.is_custom = true)
        OR (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      )
  )
), similarity_column AS (
  SELECT
    attribute.atttypid = 'uuid'::regtype AS type_valid,
    NOT attribute.attnotnull AS nullable,
    NOT attribute.atthasdef AS no_default
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = 'public.exercise_library'::regclass
    AND attribute.attname = 'similar_exercise_id'
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped
), similarity_fk AS (
  SELECT
    constraint_row.conname,
    constraint_row.convalidated,
    constraint_row.condeferrable,
    constraint_row.condeferred,
    constraint_row.confdeltype,
    constraint_row.confupdtype,
    pg_catalog.pg_get_constraintdef(constraint_row.oid, true) AS definition
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_attribute AS source_attribute
    ON source_attribute.attrelid = constraint_row.conrelid
   AND constraint_row.conkey = ARRAY[source_attribute.attnum]::smallint[]
  JOIN pg_catalog.pg_attribute AS target_attribute
    ON target_attribute.attrelid = constraint_row.confrelid
   AND constraint_row.confkey = ARRAY[target_attribute.attnum]::smallint[]
  WHERE constraint_row.conrelid = 'public.exercise_library'::regclass
    AND source_attribute.attname = 'similar_exercise_id'
    AND constraint_row.confrelid = 'public.exercise_library'::regclass
    AND target_attribute.attname = 'id'
    AND constraint_row.contype = 'f'
), similarity_index AS (
  SELECT index_row.indexname, index_row.indexdef
  FROM pg_catalog.pg_indexes AS index_row
  WHERE index_row.schemaname = 'public'
    AND index_row.tablename = 'exercise_library'
    AND index_row.indexdef ILIKE '%similar_exercise_id%'
), similarity_schema_issue AS (
  SELECT 'column shape'::text AS item
  WHERE (SELECT count(*) FROM similarity_column) <> 1
     OR EXISTS (
       SELECT 1 FROM similarity_column
       WHERE NOT type_valid OR NOT nullable OR NOT no_default
     )
  UNION ALL
  SELECT 'self-FK shape/action'
  WHERE (SELECT count(*) FROM similarity_fk) <> 1
     OR EXISTS (
       SELECT 1 FROM similarity_fk
       WHERE NOT convalidated OR condeferrable OR condeferred
          OR confdeltype <> 'n' OR confupdtype <> 'a'
     )
  UNION ALL
  SELECT 'similarity index'
  WHERE (SELECT count(*) FROM similarity_index) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM similarity_index
       WHERE indexname = 'exercise_library_similar_exercise_idx'
         AND indexdef ILIKE '%(trainer_id, similar_exercise_id)%'
         AND indexdef ILIKE
           '%WHERE%is_custom%true%similar_exercise_id IS NOT NULL%'
     )
  UNION ALL
  SELECT 'RLS state'
  WHERE NOT coalesce((
    SELECT relation.relrowsecurity AND NOT relation.relforcerowsecurity
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = 'public.exercise_library'::regclass
  ), false)
), exercise_trigger AS (
  SELECT
    trigger_row.tgname,
    trigger_row.tgenabled,
    procedure_row.oid AS function_oid,
    procedure_row.oid::regprocedure::text AS function_signature,
    procedure_row.prosecdef,
    procedure_row.proconfig,
    owner_role.rolname AS function_owner,
    pg_catalog.pg_get_triggerdef(trigger_row.oid, true) AS definition
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_proc AS procedure_row
    ON procedure_row.oid = trigger_row.tgfoid
  JOIN pg_catalog.pg_roles AS owner_role
    ON owner_role.oid = procedure_row.proowner
  WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
    AND NOT trigger_row.tgisinternal
), migration_31_object_issue AS (
  SELECT 'validator function already present'::text AS item
  WHERE to_regprocedure(
    'public.validate_exercise_similarity_target()'
  ) IS NOT NULL
  UNION ALL
  SELECT 'validator trigger already present'
  WHERE EXISTS (
    SELECT 1 FROM exercise_trigger
    WHERE tgname = 'validate_exercise_similarity_target'
  )
  UNION ALL
  SELECT 'unexpected pre-candidate trigger state'
  WHERE (SELECT count(*) FROM exercise_trigger) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM exercise_trigger
       WHERE tgname = 'set_exercise_library_updated_at'
         AND tgenabled IN ('O', 'A')
         AND function_oid = to_regprocedure('public.set_updated_at()')
         AND NOT prosecdef
     )
), similarity_state AS (
  SELECT
    source.id,
    source.trainer_id,
    source.is_custom,
    source.is_archived,
    source.similar_exercise_id,
    target.trainer_id AS target_trainer_id,
    target.is_custom AS target_is_custom,
    target.is_archived AS target_is_archived,
    CASE
      WHEN source.similar_exercise_id IS NULL THEN 'null'
      WHEN source.similar_exercise_id = source.id THEN 'self'
      WHEN target.id IS NULL THEN 'missing'
      WHEN source.trainer_id IS NOT NULL
        AND source.is_custom = true
        AND target.trainer_id IS NULL
        AND target.is_custom = false
        THEN 'custom_to_canonical'
      ELSE 'invalid'
    END AS reference_class
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
), gate AS (
  SELECT
    (ledger.exact_prefix_length IN (28, 29, 30)
      AND ledger.migration_31_count = 0) AS ledger_compatible,
    (NOT EXISTS (SELECT 1 FROM similarity_schema_issue)) AS schema_compatible,
    (
      migration_29.policy_count = 12
      AND migration_29.modes_valid
      AND migration_29.exercise_fingerprint =
        'ba1c89f91824395a74e270bc98c324b5'
      AND migration_29.wte_fingerprint =
        '2de29b956c96d994fdd93e8a06806033'
      AND NOT EXISTS (SELECT 1 FROM migration_29_policy_difference)
      AND NOT EXISTS (SELECT 1 FROM wte_reference_state WHERE NOT valid)
    ) AS migration_29_compatible,
    (
      migration_30.policy_count = 12
      AND migration_30.modes_valid
      AND migration_30.fingerprint =
        'ea0184ded73e8ffc416946ef82e27d28'
      AND NOT EXISTS (SELECT 1 FROM migration_30_policy_difference)
      AND NOT EXISTS (SELECT 1 FROM migration_30_fk_issue)
      AND NOT EXISTS (SELECT 1 FROM migration_30_invalid_reference)
    ) AS migration_30_compatible,
    (NOT EXISTS (SELECT 1 FROM migration_31_object_issue))
      AS migration_31_absent,
    (NOT EXISTS (
      SELECT 1 FROM similarity_state
      WHERE reference_class NOT IN ('null', 'custom_to_canonical')
    )) AS similarity_data_compatible
  FROM ledger_classification AS ledger
  CROSS JOIN migration_29_policy_state AS migration_29
  CROSS JOIN migration_30_policy_state AS migration_30
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_ledger_observed_and_compatible'::text AS checkpoint,
    ledger.ledger_count AS object_count,
    CASE WHEN ledger.exact_prefix_length IN (28, 29, 30)
      AND ledger.migration_31_count = 0 THEN 0 ELSE 1 END::bigint
      AS invalid_count,
    ledger.exact_prefix_length IN (28, 29, 30)
      AND ledger.migration_31_count = 0 AS passed,
    jsonb_build_object(
      'first_version', ledger.first_version,
      'last_version', ledger.last_version,
      'versions', to_jsonb(ledger.versions),
      'exact_known_prefix_length', ledger.exact_prefix_length,
      'accepted_prefixes', jsonb_build_array(28, 29, 30),
      'migration_31_ledger_count', ledger.migration_31_count,
      'note', 'ledger is reported separately; factual gates remain mandatory'
    ) AS details
  FROM ledger_classification AS ledger

  UNION ALL

  SELECT
    2, '02_similarity_schema_fk_index_rls',
    ((SELECT count(*) FROM similarity_column)
      + (SELECT count(*) FROM similarity_fk)
      + (SELECT count(*) FROM similarity_index))::bigint,
    (SELECT count(*) FROM similarity_schema_issue)::bigint,
    NOT EXISTS (SELECT 1 FROM similarity_schema_issue),
    jsonb_build_object(
      'issues', coalesce((SELECT jsonb_agg(item ORDER BY item)
        FROM similarity_schema_issue), '[]'::jsonb),
      'column', coalesce((SELECT to_jsonb(similarity_column)
        FROM similarity_column), '{}'::jsonb),
      'foreign_keys', coalesce((SELECT jsonb_agg(to_jsonb(similarity_fk))
        FROM similarity_fk), '[]'::jsonb),
      'indexes', coalesce((SELECT jsonb_agg(to_jsonb(similarity_index))
        FROM similarity_index), '[]'::jsonb)
    )

  UNION ALL

  SELECT
    3, '03_factual_migration_29_regression',
    migration_29.policy_count
      + (SELECT count(*) FROM wte_reference_state),
    ((SELECT count(*) FROM migration_29_policy_difference)
      + (SELECT count(*) FROM wte_reference_state WHERE NOT valid)
      + CASE WHEN migration_29.policy_count = 12
          AND migration_29.modes_valid
          AND migration_29.exercise_fingerprint =
            'ba1c89f91824395a74e270bc98c324b5'
          AND migration_29.wte_fingerprint =
            '2de29b956c96d994fdd93e8a06806033'
        THEN 0 ELSE 1 END)::bigint,
    gate.migration_29_compatible,
    jsonb_build_object(
      'policy_count', migration_29.policy_count,
      'policy_difference_count',
        (SELECT count(*) FROM migration_29_policy_difference),
      'policy_modes_valid', migration_29.modes_valid,
      'exercise_policy_fingerprint', migration_29.exercise_fingerprint,
      'wte_policy_fingerprint', migration_29.wte_fingerprint,
      'wte_reference_count', (SELECT count(*) FROM wte_reference_state),
      'wte_invalid_count',
        (SELECT count(*) FROM wte_reference_state WHERE NOT valid)
    )
  FROM migration_29_policy_state AS migration_29
  CROSS JOIN gate

  UNION ALL

  SELECT
    4, '04_factual_migration_30_regression',
    migration_30.policy_count + 4,
    ((SELECT count(*) FROM migration_30_policy_difference)
      + (SELECT count(*) FROM migration_30_fk_issue)
      + (SELECT count(*) FROM migration_30_invalid_reference)
      + CASE WHEN migration_30.policy_count = 12
          AND migration_30.modes_valid
          AND migration_30.fingerprint =
            'ea0184ded73e8ffc416946ef82e27d28'
        THEN 0 ELSE 1 END)::bigint,
    gate.migration_30_compatible,
    jsonb_build_object(
      'policy_count', migration_30.policy_count,
      'policy_difference_count',
        (SELECT count(*) FROM migration_30_policy_difference),
      'policy_modes_valid', migration_30.modes_valid,
      'policy_fingerprint', migration_30.fingerprint,
      'fk_issue_count', (SELECT count(*) FROM migration_30_fk_issue),
      'reference_invalid_count',
        (SELECT count(*) FROM migration_30_invalid_reference),
      'reference_invalid_classes', coalesce((
        SELECT jsonb_object_agg(path, item_count ORDER BY path)
        FROM (
          SELECT path, count(*)::bigint AS item_count
          FROM migration_30_invalid_reference GROUP BY path
        ) AS classes
      ), '{}'::jsonb)
    )
  FROM migration_30_policy_state AS migration_30
  CROSS JOIN gate

  UNION ALL

  SELECT
    5, '05_factual_migration_31_absence_and_trigger_baseline',
    (SELECT count(*) FROM exercise_trigger)::bigint,
    (SELECT count(*) FROM migration_31_object_issue)::bigint,
    gate.migration_31_absent,
    jsonb_build_object(
      'issues', coalesce((SELECT jsonb_agg(item ORDER BY item)
        FROM migration_31_object_issue), '[]'::jsonb),
      'validator_function_present', to_regprocedure(
        'public.validate_exercise_similarity_target()'
      ) IS NOT NULL,
      'triggers', coalesce((SELECT jsonb_agg(
        jsonb_build_object(
          'name', tgname,
          'enabled', tgenabled,
          'function', function_signature,
          'definition', definition
        ) ORDER BY tgname
      ) FROM exercise_trigger), '[]'::jsonb)
    )
  FROM gate

  UNION ALL

  SELECT
    6, '06_current_similarity_reference_invariant',
    count(*)::bigint,
    count(*) FILTER (
      WHERE reference_class NOT IN ('null', 'custom_to_canonical')
    )::bigint,
    gate.similarity_data_compatible,
    jsonb_build_object(
      'null_count', count(*) FILTER (WHERE reference_class = 'null'),
      'custom_to_canonical_count',
        count(*) FILTER (WHERE reference_class = 'custom_to_canonical'),
      'archived_canonical_target_count', count(*) FILTER (
        WHERE reference_class = 'custom_to_canonical'
          AND target_is_archived = true
      ),
      'missing_count', count(*) FILTER (WHERE reference_class = 'missing'),
      'self_count', count(*) FILTER (WHERE reference_class = 'self'),
      'other_invalid_count', count(*) FILTER (WHERE reference_class = 'invalid'),
      'data_fingerprint', pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          id, trainer_id, is_custom, is_archived, similar_exercise_id,
          target_trainer_id, target_is_custom, target_is_archived
        )::text), '' ORDER BY id
      ), ''))
    )
  FROM similarity_state
  CROSS JOIN gate
  GROUP BY gate.similarity_data_compatible

  UNION ALL

  SELECT
    7, '07_frozen_rehearsal_path_compatibility',
    6::bigint,
    ((NOT ledger_compatible)::integer
      + (NOT schema_compatible)::integer
      + (NOT migration_29_compatible)::integer
      + (NOT migration_30_compatible)::integer
      + (NOT migration_31_absent)::integer
      + (NOT similarity_data_compatible)::integer)::bigint,
    ledger_compatible
      AND schema_compatible
      AND migration_29_compatible
      AND migration_30_compatible
      AND migration_31_absent
      AND similarity_data_compatible,
    jsonb_build_object(
      'ledger_compatible', ledger_compatible,
      'schema_compatible', schema_compatible,
      'migration_29_compatible', migration_29_compatible,
      'migration_30_compatible', migration_30_compatible,
      'migration_31_absent', migration_31_absent,
      'similarity_data_compatible', similarity_data_compatible,
      'approved_next_file_if_true',
        'supabase/rehearsal/hosted_apply_31_similar_exercise_candidate.sql'
    )
  FROM gate
)
SELECT
  checkpoint,
  object_count,
  invalid_count,
  passed,
  details,
  bool_and(passed) OVER () AS preapply_go
FROM checkpoint
ORDER BY checkpoint_order;
