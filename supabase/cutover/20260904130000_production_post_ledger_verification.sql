/*
  Read-only factual verifier for migration 20260904130000.

  Production SQL Editor verification after the metadata-only migration-31
  ledger repair. It emits seven checkpoints and performs no writes or
  user-defined function calls. The ledger must be exact migrations 1-31 with
  migration 31 present exactly once.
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
    ('20260812120000'), ('20260813120000'), ('20260904120000'),
    ('20260904130000')
), remote_ledger AS (
  SELECT version::text AS version
  FROM supabase_migrations.schema_migrations
), ledger_duplicate AS (
  SELECT version, count(*)::bigint AS occurrence_count
  FROM remote_ledger GROUP BY version HAVING count(*) <> 1
), ledger_difference AS (
  SELECT version
  FROM (
    SELECT version FROM remote_ledger
    EXCEPT
    SELECT version FROM expected_ledger
  ) AS unexpected

  UNION ALL

  SELECT version
  FROM (
    SELECT version FROM expected_ledger
    EXCEPT
    SELECT version FROM remote_ledger
  ) AS missing
), ledger_state AS (
  SELECT count(*)::bigint AS ledger_count,
    min(version) AS first_version,
    max(version) AS last_version,
    count(*) FILTER (WHERE version = '20260904130000')::bigint
      AS migration_31_count,
    pg_catalog.md5(coalesce(string_agg(version, '' ORDER BY version), ''))
      AS fingerprint
  FROM remote_ledger
), migration_31_ledger_row AS (
  SELECT
    count(*)::bigint AS version_count,
    count(*) FILTER (
      WHERE name = 'harden_similar_exercise_integrity'
        AND statements = ARRAY[]::text[]
    )::bigint AS exact_metadata_count
  FROM supabase_migrations.schema_migrations
  WHERE version::text = '20260904130000'
), validator_function AS (
  SELECT
    procedure_row.oid,
    procedure_row.proowner,
    procedure_row.prosecdef,
    procedure_row.proconfig,
    owner_role.rolname AS owner_name,
    owner_role.rolsuper,
    owner_role.rolbypassrls,
    pg_catalog.pg_get_functiondef(procedure_row.oid) AS definition
  FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_roles AS owner_role
    ON owner_role.oid = procedure_row.proowner
  WHERE procedure_row.oid =
    to_regprocedure('public.validate_exercise_similarity_target()')
), validator_acl_issue AS (
  SELECT privilege_row.grantee, privilege_row.privilege_type
  FROM validator_function AS validator
  CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(
    (SELECT procedure_row.proacl
     FROM pg_catalog.pg_proc AS procedure_row
     WHERE procedure_row.oid = validator.oid),
    pg_catalog.acldefault('f', validator.proowner)
  )) AS privilege_row
  WHERE privilege_row.privilege_type = 'EXECUTE'
    AND privilege_row.grantee IN (
      0,
      coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'anon'), 0),
      coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'authenticated'), 0)
    )
), validator_trigger AS (
  SELECT
    trigger_row.oid,
    trigger_row.tgname,
    trigger_row.tgenabled,
    trigger_row.tgfoid,
    trigger_row.tgtype,
    pg_catalog.pg_get_triggerdef(trigger_row.oid, true) AS definition
  FROM pg_catalog.pg_trigger AS trigger_row
  WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
    AND NOT trigger_row.tgisinternal
), similarity_fk AS (
  SELECT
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
), schema_issue(issue) AS (
  SELECT 'similar_exercise_id column drift'
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = 'public.exercise_library'::regclass
      AND attribute.attname = 'similar_exercise_id'
      AND attribute.atttypid = 'uuid'::regtype
      AND NOT attribute.attnotnull
      AND NOT attribute.atthasdef
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
  )

  UNION ALL

  SELECT 'similar_exercise_id FK drift'
  WHERE (SELECT count(*) FROM similarity_fk) <> 1
     OR EXISTS (
       SELECT 1 FROM similarity_fk
       WHERE NOT convalidated OR condeferrable OR condeferred
          OR confdeltype <> 'n' OR confupdtype <> 'a'
     )

  UNION ALL

  SELECT 'similarity index drift'
  WHERE (SELECT count(*) FROM similarity_index) <> 1
     OR NOT EXISTS (
       SELECT 1 FROM similarity_index
       WHERE indexname = 'exercise_library_similar_exercise_idx'
         AND indexdef ILIKE '%(trainer_id, similar_exercise_id)%'
         AND indexdef ILIKE
           '%WHERE%is_custom%true%similar_exercise_id IS NOT NULL%'
     )

  UNION ALL

  SELECT 'exercise_library RLS drift'
  WHERE NOT coalesce((
    SELECT relation.relrowsecurity AND NOT relation.relforcerowsecurity
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = 'public.exercise_library'::regclass
  ), false)
), function_issue(issue) AS (
  SELECT 'validator function missing or duplicated'
  WHERE (SELECT count(*) FROM validator_function) <> 1

  UNION ALL

  SELECT 'validator function is not hardened'
  FROM validator_function AS validator
  WHERE NOT validator.prosecdef
     OR validator.proconfig IS DISTINCT FROM
       ARRAY['search_path=pg_catalog']::text[]
     OR NOT (
       validator.rolsuper OR validator.rolbypassrls
       OR validator.proowner = (
         SELECT relation.relowner FROM pg_catalog.pg_class AS relation
         WHERE relation.oid = 'public.exercise_library'::regclass
       )
     )

  UNION ALL

  SELECT 'validator function exposes EXECUTE to an API role'
  WHERE EXISTS (SELECT 1 FROM validator_acl_issue)
), trigger_issue(issue) AS (
  SELECT 'validator trigger shape drift'
  WHERE (
    SELECT count(*)
    FROM validator_trigger AS trigger_row
    WHERE trigger_row.tgname = 'validate_exercise_similarity_target'
      AND trigger_row.tgenabled IN ('O', 'A')
      AND trigger_row.tgfoid =
        to_regprocedure('public.validate_exercise_similarity_target()')
      AND (trigger_row.tgtype & 1) = 1
      AND (trigger_row.tgtype & 2) = 2
      AND (trigger_row.tgtype & 4) = 4
      AND (trigger_row.tgtype & 16) = 16
      AND trigger_row.definition ILIKE
        '%UPDATE OF id, trainer_id, is_custom, similar_exercise_id%'
  ) <> 1

  UNION ALL

  SELECT 'unexpected non-internal trigger count'
  WHERE (SELECT count(*) FROM validator_trigger) <> 2

  UNION ALL

  SELECT 'updated-at trigger drift'
  WHERE NOT EXISTS (
    SELECT 1 FROM validator_trigger AS trigger_row
    WHERE trigger_row.tgname = 'set_exercise_library_updated_at'
      AND trigger_row.tgenabled IN ('O', 'A')
      AND trigger_row.tgfoid = to_regprocedure('public.set_updated_at()')
  )
), similarity_state AS (
  SELECT
    source.id,
    source.similar_exercise_id,
    source.trainer_id,
    source.is_custom,
    source.is_archived,
    target.trainer_id AS target_trainer_id,
    target.is_custom AS target_is_custom,
    target.is_archived AS target_is_archived,
    CASE
      WHEN source.similar_exercise_id IS NULL THEN 'null'
      WHEN source.similar_exercise_id = source.id THEN 'self'
      WHEN target.id IS NULL THEN 'missing'
      WHEN source.trainer_id IS NOT NULL AND source.is_custom
        AND target.trainer_id IS NULL AND NOT target.is_custom
        THEN 'custom_to_canonical'
      ELSE 'invalid'
    END AS reference_class
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
), exercise_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.policyname, policy.permissive, to_jsonb(policy.roles),
        policy.cmd, policy.qual, policy.with_check
      )::text), '' ORDER BY policy.policyname, policy.cmd
    ), '')) AS fingerprint
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'exercise_library'
), wte_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.policyname, policy.permissive, to_jsonb(policy.roles),
        policy.cmd, policy.qual, policy.with_check
      )::text), '' ORDER BY policy.policyname, policy.cmd
    ), '')) AS fingerprint
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename = 'workout_template_exercises'
), wte_invalid AS (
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
), migration_30_policy_state AS (
  SELECT
    count(*)::bigint AS policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.tablename, policy.policyname, policy.permissive,
        to_jsonb(policy.roles), policy.cmd, policy.qual, policy.with_check
      )::text), '' ORDER BY policy.tablename, policy.policyname
    ), '')) AS fingerprint
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'workouts', 'workout_exercises', 'trainer_hidden_exercises'
    )
), migration_30_fk_issue(issue) AS (
  SELECT format('FK drift %s.%s', expected.source_table, expected.source_column)
  FROM (VALUES
    ('workouts'::text, 'template_id'::text, 'workout_templates'::text, 'n'::"char"),
    ('workout_exercises', 'exercise_id', 'exercise_library', 'r'::"char"),
    ('workout_exercises', 'original_exercise_id', 'exercise_library', 'n'::"char"),
    ('trainer_hidden_exercises', 'exercise_id', 'exercise_library', 'c'::"char")
  ) AS expected(source_table, source_column, target_table, delete_action)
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
), migration_30_invalid AS (
  SELECT workout.id::text AS item
  FROM public.workouts AS workout
  WHERE workout.template_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workout_templates AS template
      WHERE template.id = workout.template_id
        AND (
          (template.trainer_id = workout.trainer_id AND NOT template.is_global
            AND lower(btrim(template.category)) <> 'global')
          OR (template.trainer_id IS NULL AND template.is_global)
        )
    )
  UNION ALL
  SELECT workout_exercise.id::text
  FROM public.workout_exercises AS workout_exercise
  WHERE NOT EXISTS (
    SELECT 1 FROM public.workouts AS workout
    JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.exercise_id
    WHERE workout.id = workout_exercise.workout_id
      AND ((exercise.trainer_id = workout.trainer_id AND exercise.is_custom)
        OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom))
  )
  UNION ALL
  SELECT workout_exercise.id::text
  FROM public.workout_exercises AS workout_exercise
  WHERE workout_exercise.original_exercise_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.original_exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND ((exercise.trainer_id = workout.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom))
    )
  UNION ALL
  SELECT hidden.trainer_id::text || '/' || hidden.exercise_id::text
  FROM public.trainer_hidden_exercises AS hidden
  WHERE NOT EXISTS (
    SELECT 1 FROM public.exercise_library AS exercise
    WHERE exercise.id = hidden.exercise_id
      AND ((exercise.trainer_id = hidden.trainer_id AND exercise.is_custom)
        OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom))
  )
), verification_gate AS (
  SELECT
    ledger.ledger_count = 31
      AND ledger.first_version = '20260526000000'
      AND ledger.last_version = '20260904130000'
      AND ledger.migration_31_count = 1
      AND NOT EXISTS (SELECT 1 FROM ledger_duplicate)
      AND NOT EXISTS (SELECT 1 FROM ledger_difference)
      AS ledger_exact,
    ledger_row.version_count = 1
      AND ledger_row.exact_metadata_count = 1 AS migration_31_row_exact,
    NOT EXISTS (SELECT 1 FROM schema_issue) AS schema_valid,
    NOT EXISTS (SELECT 1 FROM function_issue) AS function_valid,
    NOT EXISTS (SELECT 1 FROM trigger_issue) AS trigger_valid,
    NOT EXISTS (
      SELECT 1 FROM similarity_state
      WHERE reference_class NOT IN ('null', 'custom_to_canonical')
    ) AS similarity_data_valid,
    exercise_policy.policy_count = 4
      AND exercise_policy.fingerprint =
        'ba1c89f91824395a74e270bc98c324b5'
      AND wte_policy.policy_count = 4
      AND wte_policy.fingerprint =
        '2de29b956c96d994fdd93e8a06806033'
      AND NOT EXISTS (SELECT 1 FROM wte_invalid)
      AS migration_29_valid,
    migration_30_policy.policy_count = 12
      AND migration_30_policy.fingerprint =
        'ea0184ded73e8ffc416946ef82e27d28'
      AND NOT EXISTS (SELECT 1 FROM migration_30_fk_issue)
      AND NOT EXISTS (SELECT 1 FROM migration_30_invalid)
      AS migration_30_valid
  FROM ledger_state AS ledger
  CROSS JOIN migration_31_ledger_row AS ledger_row
  CROSS JOIN exercise_policy_state AS exercise_policy
  CROSS JOIN wte_policy_state AS wte_policy
  CROSS JOIN migration_30_policy_state AS migration_30_policy
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_post_repair_ledger_exactly_1_to_31'::text AS checkpoint,
    ((SELECT count(*) FROM ledger_duplicate)
      + (SELECT count(*) FROM ledger_difference)
      + CASE WHEN ledger.ledger_count = 31
          AND ledger.migration_31_count = 1 THEN 0 ELSE 1 END)::bigint
      AS invalid_count,
    ledger.ledger_count = 31
      AND ledger.first_version = '20260526000000'
      AND ledger.last_version = '20260904130000'
      AND ledger.migration_31_count = 1
      AND NOT EXISTS (SELECT 1 FROM ledger_duplicate)
      AND NOT EXISTS (SELECT 1 FROM ledger_difference) AS passed,
    jsonb_build_object(
      'ledger_count', ledger.ledger_count,
      'first_version', ledger.first_version,
      'last_version', ledger.last_version,
      'migration_31_count', ledger.migration_31_count,
      'duplicate_count', (SELECT count(*) FROM ledger_duplicate),
      'difference_count', (SELECT count(*) FROM ledger_difference),
      'ledger_fingerprint', ledger.fingerprint
    ) AS details
  FROM ledger_state AS ledger

  UNION ALL

  SELECT
    2,
    '02_migration_31_ledger_row_exactly_once'::text,
    (abs(ledger_row.version_count - 1)
      + abs(ledger_row.exact_metadata_count - 1))::bigint,
    gate.migration_31_row_exact,
    jsonb_build_object(
      'version', '20260904130000',
      'version_count', ledger_row.version_count,
      'expected_name', 'harden_similar_exercise_integrity',
      'expected_statements', 'empty text array',
      'exact_metadata_count', ledger_row.exact_metadata_count
    )
  FROM migration_31_ledger_row AS ledger_row
  CROSS JOIN verification_gate AS gate

  UNION ALL

  SELECT
    3 AS checkpoint_order,
    '03_schema_fk_rls_index_unchanged'::text AS checkpoint,
    (SELECT count(*) FROM schema_issue)::bigint AS invalid_count,
    NOT EXISTS (SELECT 1 FROM schema_issue) AS passed,
    jsonb_build_object(
      'issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM schema_issue), '[]'::jsonb),
      'fk', coalesce((SELECT jsonb_agg(to_jsonb(similarity_fk)) FROM similarity_fk), '[]'::jsonb),
      'indexes', coalesce((SELECT jsonb_agg(to_jsonb(similarity_index)) FROM similarity_index), '[]'::jsonb)
    ) AS details

  UNION ALL

  SELECT
    4, '04_validator_function_security',
    (SELECT count(*) FROM function_issue)::bigint,
    NOT EXISTS (SELECT 1 FROM function_issue),
    jsonb_build_object(
      'issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM function_issue), '[]'::jsonb),
      'function_fingerprint', (SELECT pg_catalog.md5(definition) FROM validator_function),
      'owner', (SELECT owner_name FROM validator_function),
      'security_definer', (SELECT prosecdef FROM validator_function),
      'proconfig', (SELECT to_jsonb(proconfig) FROM validator_function),
      'forbidden_execute_grants', (SELECT count(*) FROM validator_acl_issue)
    )

  UNION ALL

  SELECT
    5, '05_trigger_shape_and_existing_trigger',
    (SELECT count(*) FROM trigger_issue)::bigint,
    NOT EXISTS (SELECT 1 FROM trigger_issue),
    jsonb_build_object(
      'issues', coalesce((SELECT jsonb_agg(issue ORDER BY issue) FROM trigger_issue), '[]'::jsonb),
      'triggers', coalesce((SELECT jsonb_agg(
        jsonb_build_object('name', tgname, 'enabled', tgenabled,
          'definition', definition) ORDER BY tgname
      ) FROM validator_trigger), '[]'::jsonb)
    )

  UNION ALL

  SELECT
    6, '06_similarity_data_invariant',
    count(*) FILTER (WHERE reference_class NOT IN ('null', 'custom_to_canonical'))::bigint,
    count(*) FILTER (WHERE reference_class NOT IN ('null', 'custom_to_canonical')) = 0,
    jsonb_build_object(
      'row_count', count(*),
      'null_count', count(*) FILTER (WHERE reference_class = 'null'),
      'custom_to_canonical_count', count(*) FILTER (WHERE reference_class = 'custom_to_canonical'),
      'archived_canonical_target_count', count(*) FILTER (
        WHERE reference_class = 'custom_to_canonical' AND target_is_archived
      ),
      'missing_count', count(*) FILTER (WHERE reference_class = 'missing'),
      'self_count', count(*) FILTER (WHERE reference_class = 'self'),
      'invalid_count', count(*) FILTER (WHERE reference_class = 'invalid'),
      'data_fingerprint', pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          id, trainer_id, is_custom, is_archived, similar_exercise_id,
          target_trainer_id, target_is_custom, target_is_archived
        )::text), '' ORDER BY id
      ), ''))
    )
  FROM similarity_state

  UNION ALL

  SELECT
    7, '07_migration_29_regression',
    ((SELECT count(*) FROM wte_invalid)
      + CASE WHEN exercise_policy.policy_count = 4
          AND exercise_policy.fingerprint =
            'ba1c89f91824395a74e270bc98c324b5'
          AND wte_policy.policy_count = 4
          AND wte_policy.fingerprint =
            '2de29b956c96d994fdd93e8a06806033'
        THEN 0 ELSE 1 END)::bigint,
    exercise_policy.policy_count = 4
      AND exercise_policy.fingerprint = 'ba1c89f91824395a74e270bc98c324b5'
      AND wte_policy.policy_count = 4
      AND wte_policy.fingerprint = '2de29b956c96d994fdd93e8a06806033'
      AND NOT EXISTS (SELECT 1 FROM wte_invalid),
    jsonb_build_object(
      'exercise_policy_count', exercise_policy.policy_count,
      'exercise_policy_fingerprint', exercise_policy.fingerprint,
      'wte_policy_count', wte_policy.policy_count,
      'wte_policy_fingerprint', wte_policy.fingerprint,
      'wte_invalid_count', (SELECT count(*) FROM wte_invalid)
    )
  FROM exercise_policy_state AS exercise_policy
  CROSS JOIN wte_policy_state AS wte_policy

  UNION ALL

  SELECT
    8, '08_migration_30_regression',
    ((SELECT count(*) FROM migration_30_fk_issue)
      + (SELECT count(*) FROM migration_30_invalid)
      + CASE WHEN migration_30_policy.policy_count = 12
          AND migration_30_policy.fingerprint =
            'ea0184ded73e8ffc416946ef82e27d28'
        THEN 0 ELSE 1 END)::bigint,
    migration_30_policy.policy_count = 12
      AND migration_30_policy.fingerprint = 'ea0184ded73e8ffc416946ef82e27d28'
      AND NOT EXISTS (SELECT 1 FROM migration_30_fk_issue)
      AND NOT EXISTS (SELECT 1 FROM migration_30_invalid),
    jsonb_build_object(
      'policy_count', migration_30_policy.policy_count,
      'policy_fingerprint', migration_30_policy.fingerprint,
      'fk_issue_count', (SELECT count(*) FROM migration_30_fk_issue),
      'reference_invalid_count', (SELECT count(*) FROM migration_30_invalid)
    )
  FROM migration_30_policy_state AS migration_30_policy

  UNION ALL

  SELECT
    9,
    '09_frozen_migration_31_candidate_factual_compatibility',
    ((NOT gate.ledger_exact)::integer
      + (NOT gate.migration_31_row_exact)::integer
      + (NOT gate.schema_valid)::integer
      + (NOT gate.function_valid)::integer
      + (NOT gate.trigger_valid)::integer
      + (NOT gate.similarity_data_valid)::integer
      + (NOT gate.migration_29_valid)::integer
      + (NOT gate.migration_30_valid)::integer)::bigint,
    gate.ledger_exact
      AND gate.migration_31_row_exact
      AND gate.schema_valid
      AND gate.function_valid
      AND gate.trigger_valid
      AND gate.similarity_data_valid
      AND gate.migration_29_valid
      AND gate.migration_30_valid,
    jsonb_build_object(
      'candidate_file',
        'supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql',
      'approved_candidate_sha256',
        'ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e',
      'sql_editor_can_hash_repository_file', false,
      'ledger_exact', gate.ledger_exact,
      'migration_31_row_exact', gate.migration_31_row_exact,
      'schema_valid', gate.schema_valid,
      'function_valid', gate.function_valid,
      'trigger_valid', gate.trigger_valid,
      'similarity_data_valid', gate.similarity_data_valid,
      'migration_29_valid', gate.migration_29_valid,
      'migration_30_valid', gate.migration_30_valid,
      'candidate_factually_present',
        gate.function_valid AND gate.trigger_valid
    )
  FROM verification_gate AS gate
)
SELECT
  checkpoint,
  invalid_count,
  passed,
  details,
  bool_and(passed) OVER () AS post_ledger_go
FROM checkpoint
ORDER BY checkpoint_order;
