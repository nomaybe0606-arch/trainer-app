/*
  CoachFlow remote database attestation — phase 2 (strictly read-only).

  Run the whole file in the Supabase SQL Editor, then export or copy the
  single result table back to Codex. The result has four columns:

    section      - stable section identifier;
    row_count    - number of detail rows;
    section_info - purpose and expected interpretation;
    rows         - complete JSON array of details.

  This file contains one SELECT statement. It changes no data, schema,
  policies, grants, roles, configuration or migration history and requests no
  explicit locks. Ordinary ACCESS SHARE locks taken by SELECT are unavoidable.
*/

SELECT
  audit.section,
  count(*) FILTER (WHERE audit.row_order = 1) AS row_count,
  (
    jsonb_agg(audit.details ORDER BY audit.item_key)
      FILTER (WHERE audit.row_order = 0)
  )->0 AS section_info,
  coalesce(
    jsonb_agg(
      jsonb_build_object(
        'item_key', audit.item_key,
        'details', audit.details
      )
      ORDER BY audit.item_key
    ) FILTER (WHERE audit.row_order = 1),
    '[]'::jsonb
  ) AS rows
FROM (
  /* 01. Every public index, including constraint-backed indexes. */
  SELECT
    1 AS section_order,
    0 AS row_order,
    '01_public_indexes'::text AS section,
    '__section__'::text AS item_key,
    jsonb_build_object(
      'description', 'All public indexes from pg_index, including PK/UNIQUE constraint indexes',
      'expected', 'Canonical state through 20260812120000 has 36 indexes: 13 constraint-backed and 23 standalone'
    ) AS details

  UNION ALL

  SELECT
    1,
    1,
    '01_public_indexes',
    table_relation.relname::text || '.' || index_relation.relname::text,
    jsonb_build_object(
      'schema', table_namespace.nspname::text,
      'table', table_relation.relname::text,
      'index', index_relation.relname::text,
      'owner', pg_catalog.pg_get_userbyid(index_relation.relowner)::text,
      'access_method', access_method.amname::text,
      'unique', index_row.indisunique,
      'primary', index_row.indisprimary,
      'exclusion', index_row.indisexclusion,
      'constraint_backed', constraint_row.oid IS NOT NULL,
      'valid', index_row.indisvalid,
      'ready', index_row.indisready,
      'live', index_row.indislive,
      'clustered', index_row.indisclustered,
      'replica_identity', index_row.indisreplident,
      'key_columns', index_row.indnkeyatts,
      'total_columns', index_row.indnatts,
      'predicate', pg_catalog.pg_get_expr(index_row.indpred, index_row.indrelid),
      'expressions', pg_catalog.pg_get_expr(index_row.indexprs, index_row.indrelid),
      'constraint_name', constraint_row.conname::text,
      'constraint_type', constraint_row.contype::text,
      'definition', pg_catalog.pg_get_indexdef(index_row.indexrelid),
      'definition_md5', pg_catalog.md5(pg_catalog.pg_get_indexdef(index_row.indexrelid))
    )
  FROM pg_catalog.pg_index AS index_row
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = index_row.indrelid
  JOIN pg_catalog.pg_namespace AS table_namespace
    ON table_namespace.oid = table_relation.relnamespace
  JOIN pg_catalog.pg_class AS index_relation
    ON index_relation.oid = index_row.indexrelid
  JOIN pg_catalog.pg_am AS access_method
    ON access_method.oid = index_relation.relam
  LEFT JOIN pg_catalog.pg_constraint AS constraint_row
    ON constraint_row.conindid = index_row.indexrelid
   AND constraint_row.conrelid = index_row.indrelid
   AND constraint_row.contype IN ('p', 'u', 'x')
  WHERE table_namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')

  /* 02. Public function owners, security configuration and EXECUTE ACL. */
  UNION ALL

  SELECT
    2,
    0,
    '02_public_function_security',
    '__section__',
    jsonb_build_object(
      'description', 'Owner, SECURITY DEFINER state, search_path, raw/default ACL and effective EXECUTE access',
      'note', 'PUBLIC is ACL grantee oid 0; named-role checks also include schema USAGE'
    )

  UNION ALL

  SELECT
    2,
    1,
    '02_public_function_security',
    function_row.proname::text || '(' || pg_catalog.pg_get_function_identity_arguments(function_row.oid) || ')',
    jsonb_build_object(
      'schema', function_namespace.nspname::text,
      'name', function_row.proname::text,
      'identity_arguments', pg_catalog.pg_get_function_identity_arguments(function_row.oid),
      'result', pg_catalog.pg_get_function_result(function_row.oid),
      'owner', pg_catalog.pg_get_userbyid(function_row.proowner)::text,
      'owner_is_superuser', function_owner.rolsuper,
      'owner_bypasses_rls', function_owner.rolbypassrls,
      'language', function_language.lanname::text,
      'extension_name', (
        SELECT owning_extension.extname::text
        FROM pg_catalog.pg_depend AS dependency
        JOIN pg_catalog.pg_extension AS owning_extension
          ON owning_extension.oid = dependency.refobjid
        WHERE dependency.classid = 'pg_catalog.pg_proc'::regclass
          AND dependency.objid = function_row.oid
          AND dependency.deptype = 'e'
        LIMIT 1
      ),
      'security_definer', function_row.prosecdef,
      'volatility', function_row.provolatile::text,
      'configuration', to_jsonb(coalesce(function_row.proconfig, ARRAY[]::text[])),
      'configured_search_path', (
        SELECT substring(setting FROM length('search_path=') + 1)
        FROM unnest(coalesce(function_row.proconfig, ARRAY[]::text[])) AS setting
        WHERE setting LIKE 'search_path=%'
        LIMIT 1
      ),
      'raw_acl', coalesce(function_row.proacl::text, '<default ACL>'),
      'acl_entries', coalesce((
        SELECT jsonb_agg(
          jsonb_build_object(
            'grantor', pg_catalog.pg_get_userbyid(acl_entry.grantor)::text,
            'grantee', CASE
              WHEN acl_entry.grantee = 0 THEN 'PUBLIC'
              ELSE pg_catalog.pg_get_userbyid(acl_entry.grantee)::text
            END,
            'privilege', acl_entry.privilege_type,
            'grantable', acl_entry.is_grantable
          )
          ORDER BY acl_entry.grantee, acl_entry.privilege_type
        )
        FROM pg_catalog.aclexplode(
          coalesce(
            function_row.proacl,
            pg_catalog.acldefault('f', function_row.proowner)
          )
        ) AS acl_entry
      ), '[]'::jsonb),
      'public_direct_execute', EXISTS (
        SELECT 1
        FROM pg_catalog.aclexplode(
          coalesce(
            function_row.proacl,
            pg_catalog.acldefault('f', function_row.proowner)
          )
        ) AS acl_entry
        WHERE acl_entry.grantee = 0
          AND acl_entry.privilege_type = 'EXECUTE'
      ),
      'anon_effective_execute', CASE
        WHEN pg_catalog.to_regrole('anon') IS NULL THEN NULL
        ELSE pg_catalog.has_function_privilege('anon', function_row.oid, 'EXECUTE')
      END,
      'anon_schema_usage', CASE
        WHEN pg_catalog.to_regrole('anon') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('anon', function_namespace.oid, 'USAGE')
      END,
      'authenticated_effective_execute', CASE
        WHEN pg_catalog.to_regrole('authenticated') IS NULL THEN NULL
        ELSE pg_catalog.has_function_privilege('authenticated', function_row.oid, 'EXECUTE')
      END,
      'authenticated_schema_usage', CASE
        WHEN pg_catalog.to_regrole('authenticated') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('authenticated', function_namespace.oid, 'USAGE')
      END,
      'service_role_effective_execute', CASE
        WHEN pg_catalog.to_regrole('service_role') IS NULL THEN NULL
        ELSE pg_catalog.has_function_privilege('service_role', function_row.oid, 'EXECUTE')
      END,
      'service_role_schema_usage', CASE
        WHEN pg_catalog.to_regrole('service_role') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('service_role', function_namespace.oid, 'USAGE')
      END,
      'definition_md5', pg_catalog.md5(pg_catalog.pg_get_functiondef(function_row.oid))
    )
  FROM pg_catalog.pg_proc AS function_row
  JOIN pg_catalog.pg_namespace AS function_namespace
    ON function_namespace.oid = function_row.pronamespace
  JOIN pg_catalog.pg_language AS function_language
    ON function_language.oid = function_row.prolang
  JOIN pg_catalog.pg_roles AS function_owner
    ON function_owner.oid = function_row.proowner
  WHERE function_namespace.nspname = 'public'
    AND function_row.prokind = 'f'

  /* 03. public schema ownership and ACL. */
  UNION ALL

  SELECT
    3,
    0,
    '03_public_schema_acl',
    '__section__',
    jsonb_build_object(
      'description', 'Owner, raw/default ACL and effective CREATE/USAGE for Supabase runtime roles'
    )

  UNION ALL

  SELECT
    3,
    1,
    '03_public_schema_acl',
    schema_row.nspname::text,
    jsonb_build_object(
      'schema', schema_row.nspname::text,
      'owner', pg_catalog.pg_get_userbyid(schema_row.nspowner)::text,
      'raw_acl', coalesce(schema_row.nspacl::text, '<default ACL>'),
      'acl_entries', coalesce((
        SELECT jsonb_agg(
          jsonb_build_object(
            'grantor', pg_catalog.pg_get_userbyid(acl_entry.grantor)::text,
            'grantee', CASE
              WHEN acl_entry.grantee = 0 THEN 'PUBLIC'
              ELSE pg_catalog.pg_get_userbyid(acl_entry.grantee)::text
            END,
            'privilege', acl_entry.privilege_type,
            'grantable', acl_entry.is_grantable
          )
          ORDER BY acl_entry.grantee, acl_entry.privilege_type
        )
        FROM pg_catalog.aclexplode(
          coalesce(
            schema_row.nspacl,
            pg_catalog.acldefault('n', schema_row.nspowner)
          )
        ) AS acl_entry
      ), '[]'::jsonb),
      'public_direct_privileges', to_jsonb(ARRAY(
        SELECT acl_entry.privilege_type
        FROM pg_catalog.aclexplode(
          coalesce(
            schema_row.nspacl,
            pg_catalog.acldefault('n', schema_row.nspowner)
          )
        ) AS acl_entry
        WHERE acl_entry.grantee = 0
        ORDER BY acl_entry.privilege_type
      )),
      'anon_usage', CASE
        WHEN pg_catalog.to_regrole('anon') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('anon', schema_row.oid, 'USAGE')
      END,
      'anon_create', CASE
        WHEN pg_catalog.to_regrole('anon') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('anon', schema_row.oid, 'CREATE')
      END,
      'authenticated_usage', CASE
        WHEN pg_catalog.to_regrole('authenticated') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('authenticated', schema_row.oid, 'USAGE')
      END,
      'authenticated_create', CASE
        WHEN pg_catalog.to_regrole('authenticated') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('authenticated', schema_row.oid, 'CREATE')
      END,
      'service_role_usage', CASE
        WHEN pg_catalog.to_regrole('service_role') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('service_role', schema_row.oid, 'USAGE')
      END,
      'service_role_create', CASE
        WHEN pg_catalog.to_regrole('service_role') IS NULL THEN NULL
        ELSE pg_catalog.has_schema_privilege('service_role', schema_row.oid, 'CREATE')
      END
    )
  FROM pg_catalog.pg_namespace AS schema_row
  WHERE schema_row.nspname = 'public'

  /* 04. Effective table privileges for every application table. */
  UNION ALL

  SELECT
    4,
    0,
    '04_application_table_acl',
    '__section__',
    jsonb_build_object(
      'description', 'Owner, raw/default ACL, PUBLIC direct grants and effective privileges for anon/authenticated/service_role',
      'warning', 'RLS does not govern TRUNCATE, REFERENCES or TRIGGER'
    )

  UNION ALL

  SELECT
    4,
    1,
    '04_application_table_acl',
    table_relation.relname::text,
    jsonb_build_object(
      'schema', table_namespace.nspname::text,
      'table', table_relation.relname::text,
      'owner', pg_catalog.pg_get_userbyid(table_relation.relowner)::text,
      'raw_acl', coalesce(table_relation.relacl::text, '<default ACL>'),
      'acl_entries', coalesce((
        SELECT jsonb_agg(
          jsonb_build_object(
            'grantor', pg_catalog.pg_get_userbyid(acl_entry.grantor)::text,
            'grantee', CASE
              WHEN acl_entry.grantee = 0 THEN 'PUBLIC'
              ELSE pg_catalog.pg_get_userbyid(acl_entry.grantee)::text
            END,
            'privilege', acl_entry.privilege_type,
            'grantable', acl_entry.is_grantable
          )
          ORDER BY acl_entry.grantee, acl_entry.privilege_type
        )
        FROM pg_catalog.aclexplode(
          coalesce(
            table_relation.relacl,
            pg_catalog.acldefault('r', table_relation.relowner)
          )
        ) AS acl_entry
      ), '[]'::jsonb),
      'public_direct_privileges', to_jsonb(ARRAY(
        SELECT acl_entry.privilege_type
        FROM pg_catalog.aclexplode(
          coalesce(
            table_relation.relacl,
            pg_catalog.acldefault('r', table_relation.relowner)
          )
        ) AS acl_entry
        WHERE acl_entry.grantee = 0
        ORDER BY acl_entry.privilege_type
      )),
      'anon', CASE
        WHEN pg_catalog.to_regrole('anon') IS NULL THEN NULL
        ELSE jsonb_build_object(
          'select', pg_catalog.has_table_privilege('anon', table_relation.oid, 'SELECT'),
          'insert', pg_catalog.has_table_privilege('anon', table_relation.oid, 'INSERT'),
          'update', pg_catalog.has_table_privilege('anon', table_relation.oid, 'UPDATE'),
          'delete', pg_catalog.has_table_privilege('anon', table_relation.oid, 'DELETE'),
          'truncate', pg_catalog.has_table_privilege('anon', table_relation.oid, 'TRUNCATE'),
          'references', pg_catalog.has_table_privilege('anon', table_relation.oid, 'REFERENCES'),
          'trigger', pg_catalog.has_table_privilege('anon', table_relation.oid, 'TRIGGER')
        )
      END,
      'authenticated', CASE
        WHEN pg_catalog.to_regrole('authenticated') IS NULL THEN NULL
        ELSE jsonb_build_object(
          'select', pg_catalog.has_table_privilege('authenticated', table_relation.oid, 'SELECT'),
          'insert', pg_catalog.has_table_privilege('authenticated', table_relation.oid, 'INSERT'),
          'update', pg_catalog.has_table_privilege('authenticated', table_relation.oid, 'UPDATE'),
          'delete', pg_catalog.has_table_privilege('authenticated', table_relation.oid, 'DELETE'),
          'truncate', pg_catalog.has_table_privilege('authenticated', table_relation.oid, 'TRUNCATE'),
          'references', pg_catalog.has_table_privilege('authenticated', table_relation.oid, 'REFERENCES'),
          'trigger', pg_catalog.has_table_privilege('authenticated', table_relation.oid, 'TRIGGER')
        )
      END,
      'service_role', CASE
        WHEN pg_catalog.to_regrole('service_role') IS NULL THEN NULL
        ELSE jsonb_build_object(
          'select', pg_catalog.has_table_privilege('service_role', table_relation.oid, 'SELECT'),
          'insert', pg_catalog.has_table_privilege('service_role', table_relation.oid, 'INSERT'),
          'update', pg_catalog.has_table_privilege('service_role', table_relation.oid, 'UPDATE'),
          'delete', pg_catalog.has_table_privilege('service_role', table_relation.oid, 'DELETE'),
          'truncate', pg_catalog.has_table_privilege('service_role', table_relation.oid, 'TRUNCATE'),
          'references', pg_catalog.has_table_privilege('service_role', table_relation.oid, 'REFERENCES'),
          'trigger', pg_catalog.has_table_privilege('service_role', table_relation.oid, 'TRIGGER')
        )
      END
    )
  FROM pg_catalog.pg_class AS table_relation
  JOIN pg_catalog.pg_namespace AS table_namespace
    ON table_namespace.oid = table_relation.relnamespace
  WHERE table_namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')
    AND table_relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    )

  /* 05. Existing cross-tenant or non-canonical references. */
  UNION ALL

  SELECT
    5,
    0,
    '05_reference_integrity_violations',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no rows before future reference-integrity hardening',
      'note', 'Checks actual rows only; no row is changed or repaired'
    )

  UNION ALL

  SELECT
    5,
    1,
    '05_reference_integrity_violations',
    violation.item_key,
    violation.details
  FROM (
    SELECT
      'workout_client_owner:' || workout.id AS item_key,
      jsonb_build_object(
        'kind', 'workout_client_owner_mismatch',
        'row_id', workout.id,
        'workout_trainer_id', workout.trainer_id,
        'client_id', client.id,
        'client_trainer_id', client.trainer_id
      ) AS details
    FROM public.workouts AS workout
    JOIN public.clients AS client
      ON client.id = workout.client_id
    WHERE workout.trainer_id IS DISTINCT FROM client.trainer_id

    UNION ALL

    SELECT
      'template_client_owner:' || template.id,
      jsonb_build_object(
        'kind', 'template_client_owner_mismatch',
        'row_id', template.id,
        'template_trainer_id', template.trainer_id,
        'client_id', client.id,
        'client_trainer_id', client.trainer_id
      )
    FROM public.workout_templates AS template
    JOIN public.clients AS client
      ON client.id = template.client_id
    WHERE template.trainer_id IS DISTINCT FROM client.trainer_id

    UNION ALL

    SELECT
      'global_template_client:' || template.id,
      jsonb_build_object(
        'kind', 'global_template_has_client',
        'row_id', template.id,
        'client_id', template.client_id
      )
    FROM public.workout_templates AS template
    WHERE template.trainer_id IS NULL
      AND template.is_global = true
      AND template.client_id IS NOT NULL

    UNION ALL

    SELECT
      'client_template_without_client:' || template.id,
      jsonb_build_object(
        'kind', 'client_template_without_client',
        'row_id', template.id,
        'trainer_id', template.trainer_id,
        'category', template.category
      )
    FROM public.workout_templates AS template
    WHERE lower(btrim(template.category)) = 'client'
      AND template.client_id IS NULL

    UNION ALL

    SELECT
      'non_client_template_has_client:' || template.id,
      jsonb_build_object(
        'kind', 'non_client_template_has_client',
        'row_id', template.id,
        'trainer_id', template.trainer_id,
        'category', template.category,
        'client_id', template.client_id
      )
    FROM public.workout_templates AS template
    WHERE lower(btrim(template.category)) <> 'client'
      AND template.client_id IS NOT NULL

    UNION ALL

    SELECT
      'workout_template_scope:' || workout.id,
      jsonb_build_object(
        'kind', 'workout_template_scope_mismatch',
        'row_id', workout.id,
        'workout_trainer_id', workout.trainer_id,
        'workout_client_id', workout.client_id,
        'template_id', template.id,
        'template_trainer_id', template.trainer_id,
        'template_client_id', template.client_id,
        'template_is_global', template.is_global,
        'template_category', template.category
      )
    FROM public.workouts AS workout
    JOIN public.workout_templates AS template
      ON template.id = workout.template_id
    WHERE NOT (
      (template.trainer_id IS NULL AND template.is_global = true)
      OR (
        template.trainer_id = workout.trainer_id
        AND template.is_global = false
        AND lower(btrim(template.category)) <> 'global'
      )
    )

    UNION ALL

    SELECT
      'client_template_workout:' || workout.id,
      jsonb_build_object(
        'kind', 'client_template_used_for_other_client',
        'row_id', workout.id,
        'workout_client_id', workout.client_id,
        'template_id', template.id,
        'template_client_id', template.client_id
      )
    FROM public.workouts AS workout
    JOIN public.workout_templates AS template
      ON template.id = workout.template_id
    WHERE template.client_id IS NOT NULL
      AND template.client_id IS DISTINCT FROM workout.client_id

    UNION ALL

    SELECT
      'template_exercise_scope:' || template_exercise.id,
      jsonb_build_object(
        'kind', 'template_exercise_scope_mismatch',
        'row_id', template_exercise.id,
        'template_id', template.id,
        'template_trainer_id', template.trainer_id,
        'template_is_global', template.is_global,
        'exercise_id', exercise.id,
        'exercise_trainer_id', exercise.trainer_id,
        'exercise_is_custom', exercise.is_custom
      )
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
          (exercise.trainer_id IS NULL AND exercise.is_custom = false)
          OR (
            exercise.trainer_id = template.trainer_id
            AND exercise.is_custom = true
          )
        )
      )
    )

    UNION ALL

    SELECT
      'workout_exercise_scope:' || workout_exercise.id,
      jsonb_build_object(
        'kind', 'workout_exercise_scope_mismatch',
        'row_id', workout_exercise.id,
        'workout_id', workout.id,
        'workout_trainer_id', workout.trainer_id,
        'exercise_id', exercise.id,
        'exercise_trainer_id', exercise.trainer_id,
        'exercise_is_custom', exercise.is_custom
      )
    FROM public.workout_exercises AS workout_exercise
    JOIN public.workouts AS workout
      ON workout.id = workout_exercise.workout_id
    JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.exercise_id
    WHERE NOT (
      (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      OR (
        exercise.trainer_id = workout.trainer_id
        AND exercise.is_custom = true
      )
    )

    UNION ALL

    SELECT
      'workout_original_exercise_scope:' || workout_exercise.id,
      jsonb_build_object(
        'kind', 'workout_original_exercise_scope_mismatch',
        'row_id', workout_exercise.id,
        'workout_id', workout.id,
        'workout_trainer_id', workout.trainer_id,
        'original_exercise_id', original_exercise.id,
        'original_exercise_trainer_id', original_exercise.trainer_id,
        'original_exercise_is_custom', original_exercise.is_custom
      )
    FROM public.workout_exercises AS workout_exercise
    JOIN public.workouts AS workout
      ON workout.id = workout_exercise.workout_id
    JOIN public.exercise_library AS original_exercise
      ON original_exercise.id = workout_exercise.original_exercise_id
    WHERE NOT (
      (original_exercise.trainer_id IS NULL AND original_exercise.is_custom = false)
      OR (
        original_exercise.trainer_id = workout.trainer_id
        AND original_exercise.is_custom = true
      )
    )

    UNION ALL

    SELECT
      'hidden_exercise_scope:' || hidden.trainer_id || ':' || hidden.exercise_id,
      jsonb_build_object(
        'kind', 'hidden_exercise_scope_mismatch',
        'trainer_id', hidden.trainer_id,
        'exercise_id', exercise.id,
        'exercise_trainer_id', exercise.trainer_id,
        'exercise_is_custom', exercise.is_custom
      )
    FROM public.trainer_hidden_exercises AS hidden
    JOIN public.exercise_library AS exercise
      ON exercise.id = hidden.exercise_id
    WHERE NOT (
      (exercise.trainer_id IS NULL AND exercise.is_custom = false)
      OR (
        exercise.trainer_id = hidden.trainer_id
        AND exercise.is_custom = true
      )
    )

    UNION ALL

    SELECT
      'similar_exercise_scope:' || source_exercise.id,
      jsonb_build_object(
        'kind', 'similar_exercise_scope_mismatch',
        'source_id', source_exercise.id,
        'source_trainer_id', source_exercise.trainer_id,
        'source_is_custom', source_exercise.is_custom,
        'target_id', target_exercise.id,
        'target_trainer_id', target_exercise.trainer_id,
        'target_is_custom', target_exercise.is_custom
      )
    FROM public.exercise_library AS source_exercise
    JOIN public.exercise_library AS target_exercise
      ON target_exercise.id = source_exercise.similar_exercise_id
    WHERE NOT (
      source_exercise.trainer_id IS NOT NULL
      AND source_exercise.is_custom = true
      AND target_exercise.trainer_id IS NULL
      AND target_exercise.is_custom = false
    )

    UNION ALL

    SELECT
      'system_exercise_similarity_metadata:' || exercise.id,
      jsonb_build_object(
        'kind', 'system_exercise_has_similarity_metadata',
        'exercise_id', exercise.id,
        'similar_exercise_id', exercise.similar_exercise_id,
        'similarity_profile', exercise.similarity_profile
      )
    FROM public.exercise_library AS exercise
    WHERE exercise.trainer_id IS NULL
      AND exercise.is_custom = false
      AND (
        exercise.similar_exercise_id IS NOT NULL
        OR exercise.similarity_profile IS NOT NULL
      )
  ) AS violation

  /* 06. Expected Smith squat seed and every normalized-name match. */
  UNION ALL

  SELECT
    6,
    0,
    '06_smith_squat_seed_probe',
    '__section__',
    jsonb_build_object(
      'description', 'Shows whether the expected stable ID exists and every current system/custom/archived normalized-name match',
      'warning', 'A current match can explain a present conflict but cannot prove what existed during the historical migration'
    )

  UNION ALL

  SELECT
    6,
    1,
    '06_smith_squat_seed_probe',
    probe.item_key,
    probe.details
  FROM (
    SELECT
      'expected_seed_id'::text AS item_key,
      jsonb_build_object(
        'probe', 'expected_seed_id',
        'expected_id', expected.id,
        'expected_name', expected.name,
        'exists', exercise.id IS NOT NULL,
        'actual_id', exercise.id,
        'actual_trainer_id', exercise.trainer_id,
        'actual_name', exercise.name,
        'actual_is_custom', exercise.is_custom,
        'actual_is_archived', exercise.is_archived,
        'actual_created_at', exercise.created_at
      ) AS details
    FROM (
      VALUES (
        '33333333-3333-4333-8333-000000000072'::uuid,
        'Приседания в Смите'::text
      )
    ) AS expected(id, name)
    LEFT JOIN public.exercise_library AS exercise
      ON exercise.id = expected.id

    UNION ALL

    SELECT
      'normalized_match:' || exercise.id,
      jsonb_build_object(
        'probe', 'normalized_name_match',
        'id', exercise.id,
        'trainer_id', exercise.trainer_id,
        'name', exercise.name,
        'normalized_name', regexp_replace(
          replace(lower(btrim(exercise.name)), 'ё', 'е'),
          '[^a-zа-я0-9]+',
          '',
          'g'
        ),
        'exact_original_dedupe_match',
          lower(btrim(exercise.name)) = lower(btrim('Приседания в Смите')),
        'is_custom', exercise.is_custom,
        'is_archived', exercise.is_archived,
        'created_at', exercise.created_at,
        'updated_at', exercise.updated_at
      )
    FROM public.exercise_library AS exercise
    WHERE regexp_replace(
      replace(lower(btrim(exercise.name)), 'ё', 'е'),
      '[^a-zа-я0-9]+',
      '',
      'g'
    ) = regexp_replace(
      replace(lower(btrim('Приседания в Смите')), 'ё', 'е'),
      '[^a-zа-я0-9]+',
      '',
      'g'
    )
  ) AS probe

  /* 07. Complete canonical system exercise content, including notes. */
  UNION ALL

  SELECT
    7,
    0,
    '07_system_exercises_full',
    '__section__',
    jsonb_build_object(
      'description', 'Every canonical system exercise with all seed-relevant fields and a deterministic content hash'
    )

  UNION ALL

  SELECT
    7,
    1,
    '07_system_exercises_full',
    exercise.id::text,
    jsonb_build_object(
      'id', exercise.id,
      'trainer_id', exercise.trainer_id,
      'name', exercise.name,
      'muscle_group', exercise.muscle_group,
      'category', exercise.category,
      'equipment', exercise.equipment,
      'pattern', exercise.pattern,
      'goal', exercise.goal,
      'notes', exercise.notes,
      'variation_type', exercise.variation_type,
      'is_custom', exercise.is_custom,
      'is_archived', exercise.is_archived,
      'similar_exercise_id', exercise.similar_exercise_id,
      'similarity_profile', exercise.similarity_profile,
      'created_at', exercise.created_at,
      'updated_at', exercise.updated_at,
      'seed_fields_md5', pg_catalog.md5(jsonb_build_array(
        exercise.name,
        exercise.muscle_group,
        exercise.category,
        exercise.equipment,
        exercise.pattern,
        exercise.goal,
        exercise.notes,
        exercise.variation_type,
        exercise.is_custom,
        exercise.is_archived,
        exercise.similar_exercise_id,
        exercise.similarity_profile
      )::text)
    )
  FROM public.exercise_library AS exercise
  WHERE exercise.trainer_id IS NULL
    AND exercise.is_custom = false

  /* 08. Complete canonical global template parents. */
  UNION ALL

  SELECT
    8,
    0,
    '08_system_templates_full',
    '__section__',
    jsonb_build_object(
      'description', 'All seven canonical global template parent rows with seed-relevant fields'
    )

  UNION ALL

  SELECT
    8,
    1,
    '08_system_templates_full',
    template.id::text,
    jsonb_build_object(
      'id', template.id,
      'trainer_id', template.trainer_id,
      'name', template.name,
      'description', template.description,
      'category', template.category,
      'client_id', template.client_id,
      'is_global', template.is_global,
      'created_at', template.created_at,
      'updated_at', template.updated_at,
      'seed_fields_md5', pg_catalog.md5(jsonb_build_array(
        template.name,
        template.description,
        template.category,
        template.client_id,
        template.is_global
      )::text)
    )
  FROM public.workout_templates AS template
  WHERE template.trainer_id IS NULL
    AND template.is_global = true

  /* 09. Complete children of canonical global templates. */
  UNION ALL

  SELECT
    9,
    0,
    '09_system_template_exercises_full',
    '__section__',
    jsonb_build_object(
      'description', 'Every child row of the seven global templates, including linked exercise ownership and all prescribed values'
    )

  UNION ALL

  SELECT
    9,
    1,
    '09_system_template_exercises_full',
    template_exercise.template_id || ':' || lpad(template_exercise.order_index::text, 6, '0') || ':' || template_exercise.id,
    jsonb_build_object(
      'id', template_exercise.id,
      'template_id', template_exercise.template_id,
      'template_name', template.name,
      'exercise_id', template_exercise.exercise_id,
      'exercise_name', exercise.name,
      'exercise_trainer_id', exercise.trainer_id,
      'exercise_is_custom', exercise.is_custom,
      'order_index', template_exercise.order_index,
      'target_sets', template_exercise.target_sets,
      'target_reps', template_exercise.target_reps,
      'target_rpe', template_exercise.target_rpe,
      'rest_seconds', template_exercise.rest_seconds,
      'notes', template_exercise.notes,
      'created_at', template_exercise.created_at,
      'updated_at', template_exercise.updated_at,
      'seed_fields_md5', pg_catalog.md5(jsonb_build_array(
        template_exercise.template_id,
        template_exercise.exercise_id,
        template_exercise.order_index,
        template_exercise.target_sets,
        template_exercise.target_reps,
        template_exercise.target_rpe,
        template_exercise.rest_seconds,
        template_exercise.notes
      )::text)
    )
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  LEFT JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
  WHERE template.trainer_id IS NULL
    AND template.is_global = true

  /* 10. Persisted public-column comments created by migrations. */
  UNION ALL

  SELECT
    10,
    0,
    '10_public_column_comments',
    '__section__',
    jsonb_build_object(
      'description', 'Non-null comments on public table columns; current migrations define two exercise similarity comments'
    )

  UNION ALL

  SELECT
    10,
    1,
    '10_public_column_comments',
    table_relation.relname::text || '.' || attribute.attname::text,
    jsonb_build_object(
      'table', table_relation.relname::text,
      'column', attribute.attname::text,
      'comment', description.description
    )
  FROM pg_catalog.pg_description AS description
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = description.objoid
  JOIN pg_catalog.pg_namespace AS table_namespace
    ON table_namespace.oid = table_relation.relnamespace
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = table_relation.oid
   AND attribute.attnum = description.objsubid
  WHERE table_namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')
    AND description.objsubid > 0

  /* 11. Physical foreign-key orphan audit for every application path. */
  UNION ALL

  SELECT
    11,
    0,
    '11_physical_fk_orphans',
    '__section__',
    jsonb_build_object(
      'description', 'Must contain no rows; explicitly checks every application FK path, including the five NOT VALID auth FKs'
    )

  UNION ALL

  SELECT
    11,
    1,
    '11_physical_fk_orphans',
    orphan.item_key,
    orphan.details
  FROM (
    SELECT
      'trainer_profiles.id:' || profile.id AS item_key,
      jsonb_build_object('path', 'trainer_profiles.id -> auth.users.id', 'source_id', profile.id, 'missing_id', profile.id) AS details
    FROM public.trainer_profiles AS profile
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = profile.id
    WHERE auth_user.id IS NULL

    UNION ALL

    SELECT
      'clients.trainer_id:' || client.id,
      jsonb_build_object('path', 'clients.trainer_id -> auth.users.id', 'source_id', client.id, 'missing_id', client.trainer_id)
    FROM public.clients AS client
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = client.trainer_id
    WHERE auth_user.id IS NULL

    UNION ALL

    SELECT
      'exercise_library.trainer_id:' || exercise.id,
      jsonb_build_object('path', 'exercise_library.trainer_id -> auth.users.id', 'source_id', exercise.id, 'missing_id', exercise.trainer_id)
    FROM public.exercise_library AS exercise
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = exercise.trainer_id
    WHERE exercise.trainer_id IS NOT NULL
      AND auth_user.id IS NULL

    UNION ALL

    SELECT
      'workout_templates.trainer_id:' || template.id,
      jsonb_build_object('path', 'workout_templates.trainer_id -> auth.users.id', 'source_id', template.id, 'missing_id', template.trainer_id)
    FROM public.workout_templates AS template
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = template.trainer_id
    WHERE template.trainer_id IS NOT NULL
      AND auth_user.id IS NULL

    UNION ALL

    SELECT
      'workouts.trainer_id:' || workout.id,
      jsonb_build_object('path', 'workouts.trainer_id -> auth.users.id', 'source_id', workout.id, 'missing_id', workout.trainer_id)
    FROM public.workouts AS workout
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = workout.trainer_id
    WHERE auth_user.id IS NULL

    UNION ALL

    SELECT
      'trainer_hidden_exercises.trainer_id:' || hidden.trainer_id || ':' || hidden.exercise_id,
      jsonb_build_object('path', 'trainer_hidden_exercises.trainer_id -> auth.users.id', 'source_id', hidden.trainer_id || ':' || hidden.exercise_id, 'missing_id', hidden.trainer_id)
    FROM public.trainer_hidden_exercises AS hidden
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = hidden.trainer_id
    WHERE auth_user.id IS NULL

    UNION ALL

    SELECT
      'user_roles.user_id:' || user_role.user_id,
      jsonb_build_object('path', 'user_roles.user_id -> auth.users.id', 'source_id', user_role.user_id, 'missing_id', user_role.user_id)
    FROM public.user_roles AS user_role
    LEFT JOIN auth.users AS auth_user
      ON auth_user.id = user_role.user_id
    WHERE auth_user.id IS NULL

    UNION ALL

    SELECT
      'workout_templates.client_id:' || template.id,
      jsonb_build_object('path', 'workout_templates.client_id -> clients.id', 'source_id', template.id, 'missing_id', template.client_id)
    FROM public.workout_templates AS template
    LEFT JOIN public.clients AS client
      ON client.id = template.client_id
    WHERE template.client_id IS NOT NULL
      AND client.id IS NULL

    UNION ALL

    SELECT
      'workout_template_exercises.template_id:' || template_exercise.id,
      jsonb_build_object('path', 'workout_template_exercises.template_id -> workout_templates.id', 'source_id', template_exercise.id, 'missing_id', template_exercise.template_id)
    FROM public.workout_template_exercises AS template_exercise
    LEFT JOIN public.workout_templates AS template
      ON template.id = template_exercise.template_id
    WHERE template.id IS NULL

    UNION ALL

    SELECT
      'workout_template_exercises.exercise_id:' || template_exercise.id,
      jsonb_build_object('path', 'workout_template_exercises.exercise_id -> exercise_library.id', 'source_id', template_exercise.id, 'missing_id', template_exercise.exercise_id)
    FROM public.workout_template_exercises AS template_exercise
    LEFT JOIN public.exercise_library AS exercise
      ON exercise.id = template_exercise.exercise_id
    WHERE exercise.id IS NULL

    UNION ALL

    SELECT
      'workouts.client_id:' || workout.id,
      jsonb_build_object('path', 'workouts.client_id -> clients.id', 'source_id', workout.id, 'missing_id', workout.client_id)
    FROM public.workouts AS workout
    LEFT JOIN public.clients AS client
      ON client.id = workout.client_id
    WHERE client.id IS NULL

    UNION ALL

    SELECT
      'workouts.template_id:' || workout.id,
      jsonb_build_object('path', 'workouts.template_id -> workout_templates.id', 'source_id', workout.id, 'missing_id', workout.template_id)
    FROM public.workouts AS workout
    LEFT JOIN public.workout_templates AS template
      ON template.id = workout.template_id
    WHERE workout.template_id IS NOT NULL
      AND template.id IS NULL

    UNION ALL

    SELECT
      'workout_exercises.workout_id:' || workout_exercise.id,
      jsonb_build_object('path', 'workout_exercises.workout_id -> workouts.id', 'source_id', workout_exercise.id, 'missing_id', workout_exercise.workout_id)
    FROM public.workout_exercises AS workout_exercise
    LEFT JOIN public.workouts AS workout
      ON workout.id = workout_exercise.workout_id
    WHERE workout.id IS NULL

    UNION ALL

    SELECT
      'workout_exercises.exercise_id:' || workout_exercise.id,
      jsonb_build_object('path', 'workout_exercises.exercise_id -> exercise_library.id', 'source_id', workout_exercise.id, 'missing_id', workout_exercise.exercise_id)
    FROM public.workout_exercises AS workout_exercise
    LEFT JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.exercise_id
    WHERE exercise.id IS NULL

    UNION ALL

    SELECT
      'workout_exercises.original_exercise_id:' || workout_exercise.id,
      jsonb_build_object('path', 'workout_exercises.original_exercise_id -> exercise_library.id', 'source_id', workout_exercise.id, 'missing_id', workout_exercise.original_exercise_id)
    FROM public.workout_exercises AS workout_exercise
    LEFT JOIN public.exercise_library AS exercise
      ON exercise.id = workout_exercise.original_exercise_id
    WHERE workout_exercise.original_exercise_id IS NOT NULL
      AND exercise.id IS NULL

    UNION ALL

    SELECT
      'workout_exercise_sets.workout_exercise_id:' || workout_set.id,
      jsonb_build_object('path', 'workout_exercise_sets.workout_exercise_id -> workout_exercises.id', 'source_id', workout_set.id, 'missing_id', workout_set.workout_exercise_id)
    FROM public.workout_exercise_sets AS workout_set
    LEFT JOIN public.workout_exercises AS workout_exercise
      ON workout_exercise.id = workout_set.workout_exercise_id
    WHERE workout_exercise.id IS NULL

    UNION ALL

    SELECT
      'client_measurements.client_id:' || measurement.id,
      jsonb_build_object('path', 'client_measurements.client_id -> clients.id', 'source_id', measurement.id, 'missing_id', measurement.client_id)
    FROM public.client_measurements AS measurement
    LEFT JOIN public.clients AS client
      ON client.id = measurement.client_id
    WHERE client.id IS NULL

    UNION ALL

    SELECT
      'trainer_hidden_exercises.exercise_id:' || hidden.trainer_id || ':' || hidden.exercise_id,
      jsonb_build_object('path', 'trainer_hidden_exercises.exercise_id -> exercise_library.id', 'source_id', hidden.trainer_id || ':' || hidden.exercise_id, 'missing_id', hidden.exercise_id)
    FROM public.trainer_hidden_exercises AS hidden
    LEFT JOIN public.exercise_library AS exercise
      ON exercise.id = hidden.exercise_id
    WHERE exercise.id IS NULL

    UNION ALL

    SELECT
      'feedback.user_id:' || feedback.id,
      jsonb_build_object('path', 'feedback.user_id -> trainer_profiles.id', 'source_id', feedback.id, 'missing_id', feedback.user_id)
    FROM public.feedback AS feedback
    LEFT JOIN public.trainer_profiles AS profile
      ON profile.id = feedback.user_id
    WHERE profile.id IS NULL

    UNION ALL

    SELECT
      'exercise_library.similar_exercise_id:' || exercise.id,
      jsonb_build_object('path', 'exercise_library.similar_exercise_id -> exercise_library.id', 'source_id', exercise.id, 'missing_id', exercise.similar_exercise_id)
    FROM public.exercise_library AS exercise
    LEFT JOIN public.exercise_library AS target_exercise
      ON target_exercise.id = exercise.similar_exercise_id
    WHERE exercise.similar_exercise_id IS NOT NULL
      AND target_exercise.id IS NULL
  ) AS orphan

  /* 12. Default privileges that affect future public objects. */
  UNION ALL

  SELECT
    12,
    0,
    '12_default_acl',
    '__section__',
    jsonb_build_object(
      'description', 'Global or public-scoped default privileges; review before designing durable ACL hardening'
    )

  UNION ALL

  SELECT
    12,
    1,
    '12_default_acl',
    pg_catalog.pg_get_userbyid(default_acl.defaclrole)::text
      || ':' || coalesce(default_schema.nspname::text, '<global>'::text)
      || ':' || default_acl.defaclobjtype::text,
    jsonb_build_object(
      'owner', pg_catalog.pg_get_userbyid(default_acl.defaclrole)::text,
      'schema', coalesce(default_schema.nspname::text, '<global>'::text),
      'object_type', CASE default_acl.defaclobjtype::text
        WHEN 'r' THEN 'table'
        WHEN 'S' THEN 'sequence'
        WHEN 'f' THEN 'function'
        WHEN 'T' THEN 'type'
        WHEN 'n' THEN 'schema'
        ELSE default_acl.defaclobjtype::text
      END,
      'raw_acl', default_acl.defaclacl::text,
      'acl_entries', coalesce((
        SELECT jsonb_agg(
          jsonb_build_object(
            'grantor', pg_catalog.pg_get_userbyid(acl_entry.grantor)::text,
            'grantee', CASE
              WHEN acl_entry.grantee = 0 THEN 'PUBLIC'
              ELSE pg_catalog.pg_get_userbyid(acl_entry.grantee)::text
            END,
            'privilege', acl_entry.privilege_type,
            'grantable', acl_entry.is_grantable
          )
          ORDER BY acl_entry.grantee, acl_entry.privilege_type
        )
        FROM pg_catalog.aclexplode(default_acl.defaclacl) AS acl_entry
      ), '[]'::jsonb)
    )
  FROM pg_catalog.pg_default_acl AS default_acl
  LEFT JOIN pg_catalog.pg_namespace AS default_schema
    ON default_schema.oid = default_acl.defaclnamespace
  WHERE default_acl.defaclnamespace = 0
     OR default_schema.nspname = 'public'

  /* 13. Column-level ACL on application tables. */
  UNION ALL

  SELECT
    13,
    0,
    '13_application_column_acl',
    '__section__',
    jsonb_build_object(
      'description', 'Expected to be empty; column grants can remain effective after table-level revokes'
    )

  UNION ALL

  SELECT
    13,
    1,
    '13_application_column_acl',
    table_relation.relname::text || '.' || attribute.attname::text,
    jsonb_build_object(
      'table', table_relation.relname::text,
      'column', attribute.attname::text,
      'raw_acl', attribute.attacl::text,
      'acl_entries', coalesce((
        SELECT jsonb_agg(
          jsonb_build_object(
            'grantor', pg_catalog.pg_get_userbyid(acl_entry.grantor)::text,
            'grantee', CASE
              WHEN acl_entry.grantee = 0 THEN 'PUBLIC'
              ELSE pg_catalog.pg_get_userbyid(acl_entry.grantee)::text
            END,
            'privilege', acl_entry.privilege_type,
            'grantable', acl_entry.is_grantable
          )
          ORDER BY acl_entry.grantee, acl_entry.privilege_type
        )
        FROM pg_catalog.aclexplode(attribute.attacl) AS acl_entry
      ), '[]'::jsonb)
    )
  FROM pg_catalog.pg_attribute AS attribute
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = attribute.attrelid
  JOIN pg_catalog.pg_namespace AS table_namespace
    ON table_namespace.oid = table_relation.relnamespace
  WHERE table_namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')
    AND table_relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    )
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped
    AND attribute.attacl IS NOT NULL
) AS audit
GROUP BY
  audit.section_order,
  audit.section
ORDER BY
  audit.section_order;
