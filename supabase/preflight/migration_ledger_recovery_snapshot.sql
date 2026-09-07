/*
  CoachFlow migration-ledger recovery snapshot (strictly read-only).

  Run immediately before and after a future metadata-only migration repair.
  It safely represents a physically absent migration ledger as zero rows.
  Export the complete result both times. Only section 01_migration_ledger may
  change. Every other count, fingerprint and details value must remain exact.

  Fingerprints contain no row values. They are deterministic MD5 summaries for
  accidental-change detection, not cryptographic signatures or backups.

  This file contains one SELECT statement. It changes no data, schema,
  policies, grants, roles, configuration or migration history and requests no
  explicit locks. Ordinary ACCESS SHARE locks taken by SELECT are unavoidable.
*/

SELECT
  snapshot.section,
  snapshot.object_count,
  snapshot.fingerprint,
  snapshot.details
FROM (
  /* 01. This is the only section expected to change during ledger repair. */
  SELECT
    1 AS section_order,
    '01_migration_ledger'::text AS section,
    count(*)::bigint AS object_count,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(to_jsonb(migration)::text),
        '' ORDER BY migration.version::text
      ),
      ''
    )) AS fingerprint,
    jsonb_build_object(
      'versions', coalesce(
        jsonb_agg(migration.version::text ORDER BY migration.version::text),
        '[]'::jsonb
      ),
      'expected_before_repair', 0,
      'expected_after_repair', 28,
      'highest_expected_after_repair', '20260812120000',
      'must_remain_pending', '20260813120000'
    ) AS details
  FROM XMLTABLE(
    '/table/row'
    PASSING query_to_xml(
      CASE
        WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
          'SELECT NULL::text AS version WHERE false'
        ELSE
          'SELECT version::text AS version FROM supabase_migrations.schema_migrations ORDER BY version::text'
      END,
      true,
      false,
      ''
    )
    COLUMNS version text PATH 'version/text()'
  ) AS migration

  UNION ALL

  /* 02. The 12 application tables and all 128 columns. */
  SELECT
    2,
    '02_public_tables_and_columns',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(jsonb_build_array(
          relation.relname::text,
          relation.relkind::text,
          pg_catalog.pg_get_userbyid(relation.relowner)::text,
          relation.relrowsecurity,
          relation.relforcerowsecurity,
          relation.relreplident::text,
          coalesce(relation.relacl::text, '<default ACL>'),
          attribute.attnum,
          attribute.attname::text,
          pg_catalog.format_type(attribute.atttypid, attribute.atttypmod),
          attribute.attnotnull,
          pg_catalog.pg_get_expr(column_default.adbin, column_default.adrelid),
          attribute.attidentity::text,
          attribute.attgenerated::text,
          attribute.attcollation,
          coalesce(attribute.attacl::text, '<no column ACL>'),
          pg_catalog.col_description(relation.oid, attribute.attnum)
        )::text),
        '' ORDER BY relation.relname::text, attribute.attnum
      ),
      ''
    )),
    jsonb_build_object(
      'table_count', count(DISTINCT relation.oid),
      'expected_table_count', 12,
      'expected_column_count', 128
    )
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
  LEFT JOIN pg_catalog.pg_attrdef AS column_default
    ON column_default.adrelid = attribute.attrelid
   AND column_default.adnum = attribute.attnum
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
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

  UNION ALL

  /* 03. All physical indexes on the application tables. */
  SELECT
    3,
    '03_public_indexes',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(jsonb_build_array(
          table_relation.relname::text,
          index_relation.relname::text,
          pg_catalog.pg_get_userbyid(index_relation.relowner)::text,
          access_method.amname::text,
          index_row.indisunique,
          index_row.indisprimary,
          index_row.indisexclusion,
          index_row.indisvalid,
          index_row.indisready,
          index_row.indislive,
          index_row.indisclustered,
          index_row.indisreplident,
          index_row.indnkeyatts,
          index_row.indnatts,
          pg_catalog.pg_get_expr(index_row.indpred, index_row.indrelid),
          pg_catalog.pg_get_expr(index_row.indexprs, index_row.indrelid),
          pg_catalog.pg_get_indexdef(index_row.indexrelid)
        )::text),
        '' ORDER BY table_relation.relname::text, index_relation.relname::text
      ),
      ''
    )),
    jsonb_build_object('expected_index_count', 36)
  FROM pg_catalog.pg_index AS index_row
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = index_row.indrelid
  JOIN pg_catalog.pg_namespace AS table_namespace
    ON table_namespace.oid = table_relation.relnamespace
  JOIN pg_catalog.pg_class AS index_relation
    ON index_relation.oid = index_row.indexrelid
  JOIN pg_catalog.pg_am AS access_method
    ON access_method.oid = index_relation.relam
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

  UNION ALL

  /* 04. The pre-hardening remote is expected to keep 18 policies. */
  SELECT
    4,
    '04_rls_policies',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(jsonb_build_array(
          policy.schemaname,
          policy.tablename,
          policy.policyname,
          policy.permissive,
          to_jsonb(policy.roles),
          policy.cmd,
          policy.qual,
          policy.with_check
        )::text),
        '' ORDER BY policy.schemaname, policy.tablename, policy.policyname
      ),
      ''
    )),
    jsonb_build_object('expected_policy_count_before_hardening', 18)
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'

  UNION ALL

  /* 05. All non-extension public functions. */
  SELECT
    5,
    '05_public_functions',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(jsonb_build_array(
          function_row.proname::text,
          pg_catalog.pg_get_function_identity_arguments(function_row.oid),
          pg_catalog.pg_get_function_result(function_row.oid),
          pg_catalog.pg_get_userbyid(function_row.proowner)::text,
          function_row.prosecdef,
          function_row.provolatile::text,
          to_jsonb(coalesce(function_row.proconfig, ARRAY[]::text[])),
          coalesce(function_row.proacl::text, '<default ACL>'),
          pg_catalog.pg_get_functiondef(function_row.oid)
        )::text),
        '' ORDER BY function_row.proname::text,
          pg_catalog.pg_get_function_identity_arguments(function_row.oid)
      ),
      ''
    )),
    jsonb_build_object('expected_application_function_count', 5)
  FROM pg_catalog.pg_proc AS function_row
  JOIN pg_catalog.pg_namespace AS function_namespace
    ON function_namespace.oid = function_row.pronamespace
  WHERE function_namespace.nspname = 'public'
    AND function_row.prokind = 'f'
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_depend AS dependency
      WHERE dependency.classid = 'pg_catalog.pg_proc'::regclass
        AND dependency.objid = function_row.oid
        AND dependency.deptype = 'e'
    )

  UNION ALL

  /* 06. Application triggers, including the two auth.users triggers. */
  SELECT
    6,
    '06_application_triggers',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(jsonb_build_array(
          table_namespace.nspname::text,
          relation.relname::text,
          trigger_row.tgname::text,
          trigger_row.tgenabled::text,
          function_namespace.nspname::text,
          function_row.proname::text,
          pg_catalog.pg_get_triggerdef(trigger_row.oid, true)
        )::text),
        '' ORDER BY table_namespace.nspname::text, relation.relname::text, trigger_row.tgname::text
      ),
      ''
    )),
    jsonb_build_object('expected_trigger_count', 12)
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = trigger_row.tgrelid
  JOIN pg_catalog.pg_namespace AS table_namespace
    ON table_namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_proc AS function_row
    ON function_row.oid = trigger_row.tgfoid
  JOIN pg_catalog.pg_namespace AS function_namespace
    ON function_namespace.oid = function_row.pronamespace
  WHERE NOT trigger_row.tgisinternal
    AND (
      table_namespace.nspname = 'public'
      OR function_namespace.nspname = 'public'
    )

  UNION ALL

  /* 07. All application constraints and their validation state. */
  SELECT
    7,
    '07_public_constraints',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(jsonb_build_array(
          relation.relname::text,
          constraint_row.conname::text,
          constraint_row.contype::text,
          constraint_row.convalidated,
          constraint_row.condeferrable,
          constraint_row.condeferred,
          pg_catalog.pg_get_constraintdef(constraint_row.oid, true)
        )::text),
        '' ORDER BY relation.relname::text, constraint_row.conname::text
      ),
      ''
    )),
    jsonb_build_object('expected_constraint_count', 39)
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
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

  UNION ALL

  /* 08. Extension state is not expected to change during metadata repair. */
  SELECT
    8,
    '08_extensions',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(jsonb_build_array(
          extension.extname::text,
          extension.extversion,
          namespace.nspname::text
        )::text),
        '' ORDER BY extension.extname::text
      ),
      ''
    )),
    jsonb_build_object('expected_observed_extension_count', 5)
  FROM pg_catalog.pg_extension AS extension
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = extension.extnamespace

  UNION ALL

  /* 09. Full canonical system-exercise content. */
  SELECT
    9,
    '09_system_exercises',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(to_jsonb(exercise)::text),
        '' ORDER BY exercise.id::text
      ),
      ''
    )),
    jsonb_build_object(
      'expected_system_exercise_count', 293,
      'accepted_missing_seed', '33333333-3333-4333-8333-000000000072'
    )
  FROM public.exercise_library AS exercise
  WHERE exercise.trainer_id IS NULL
    AND exercise.is_custom = false

  UNION ALL

  /* 10. Full canonical global-template parents. */
  SELECT
    10,
    '10_system_templates',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(to_jsonb(template)::text),
        '' ORDER BY template.id::text
      ),
      ''
    )),
    jsonb_build_object('expected_system_template_count', 7)
  FROM public.workout_templates AS template
  WHERE template.trainer_id IS NULL
    AND template.is_global = true

  UNION ALL

  /* 11. Full children of canonical global templates. */
  SELECT
    11,
    '11_system_template_children',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(to_jsonb(template_exercise)::text),
        '' ORDER BY template_exercise.template_id::text,
          template_exercise.order_index,
          template_exercise.id::text
      ),
      ''
    )),
    jsonb_build_object('expected_system_template_child_count', 24)
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  WHERE template.trainer_id IS NULL
    AND template.is_global = true

  UNION ALL

  /* 12-23. Complete row fingerprints for every public application table. */
  SELECT 12, '12_data_trainer_profiles', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.trainer_profiles')
  FROM public.trainer_profiles AS row_data

  UNION ALL

  SELECT 13, '13_data_clients', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.clients')
  FROM public.clients AS row_data

  UNION ALL

  SELECT 14, '14_data_exercise_library', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.exercise_library')
  FROM public.exercise_library AS row_data

  UNION ALL

  SELECT 15, '15_data_workout_templates', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.workout_templates')
  FROM public.workout_templates AS row_data

  UNION ALL

  SELECT 16, '16_data_workout_template_exercises', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.workout_template_exercises')
  FROM public.workout_template_exercises AS row_data

  UNION ALL

  SELECT 17, '17_data_workouts', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.workouts')
  FROM public.workouts AS row_data

  UNION ALL

  SELECT 18, '18_data_workout_exercises', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.workout_exercises')
  FROM public.workout_exercises AS row_data

  UNION ALL

  SELECT 19, '19_data_workout_exercise_sets', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.workout_exercise_sets')
  FROM public.workout_exercise_sets AS row_data

  UNION ALL

  SELECT 20, '20_data_client_measurements', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.client_measurements')
  FROM public.client_measurements AS row_data

  UNION ALL

  SELECT 21, '21_data_trainer_hidden_exercises', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(to_jsonb(row_data)::text),
      '' ORDER BY row_data.trainer_id::text, row_data.exercise_id::text
    ), '')),
    jsonb_build_object('table', 'public.trainer_hidden_exercises')
  FROM public.trainer_hidden_exercises AS row_data

  UNION ALL

  SELECT 22, '22_data_user_roles', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.user_id::text), '')),
    jsonb_build_object('table', 'public.user_roles')
  FROM public.user_roles AS row_data

  UNION ALL

  SELECT 23, '23_data_feedback', count(*)::bigint,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(to_jsonb(row_data)::text), '' ORDER BY row_data.id::text), '')),
    jsonb_build_object('table', 'public.feedback')
  FROM public.feedback AS row_data

  UNION ALL

  /* 24. Auth identities are fingerprinted but never exposed in the result. */
  SELECT
    24,
    '24_data_auth_users',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(to_jsonb(auth_user)::text),
        '' ORDER BY auth_user.id::text
      ),
      ''
    )),
    jsonb_build_object(
      'table', 'auth.users',
      'note', 'Only count and fingerprint are returned; no identity values are emitted.'
    )
  FROM auth.users AS auth_user

  UNION ALL

  /* 25. Session settings that influence textual row serialization. */
  SELECT
    25,
    '25_serialization_context',
    1::bigint,
    pg_catalog.md5(jsonb_build_array(
      current_setting('TimeZone'),
      current_setting('DateStyle'),
      current_setting('IntervalStyle'),
      current_setting('extra_float_digits'),
      current_setting('bytea_output'),
      current_setting('lc_numeric')
    )::text),
    jsonb_build_object(
      'timezone', current_setting('TimeZone'),
      'date_style', current_setting('DateStyle'),
      'interval_style', current_setting('IntervalStyle'),
      'extra_float_digits', current_setting('extra_float_digits'),
      'bytea_output', current_setting('bytea_output'),
      'lc_numeric', current_setting('lc_numeric'),
      'requirement', 'Must match before and after so full-row fingerprints are comparable.'
    )

  UNION ALL

  /* 26. ACL metadata must remain unchanged during ledger repair. */
  SELECT
    26,
    '26_security_acl',
    count(*)::bigint,
    pg_catalog.md5(coalesce(
      string_agg(
        pg_catalog.md5(acl_object.details::text),
        '' ORDER BY acl_object.item_key
      ),
      ''
    )),
    jsonb_build_object(
      'scope', 'public schema, 12 application tables and columns, public functions, global/public default ACL',
      'expected_change', 'none'
    )
  FROM (
    SELECT
      'schema:public'::text AS item_key,
      jsonb_build_array(
        'schema',
        namespace.nspname::text,
        pg_catalog.pg_get_userbyid(namespace.nspowner)::text,
        coalesce(namespace.nspacl::text, '<default ACL>')
      ) AS details
    FROM pg_catalog.pg_namespace AS namespace
    WHERE namespace.nspname = 'public'

    UNION ALL

    SELECT
      'table:' || relation.relname::text,
      jsonb_build_array(
        'table',
        relation.relname::text,
        pg_catalog.pg_get_userbyid(relation.relowner)::text,
        coalesce(relation.relacl::text, '<default ACL>')
      )
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND relation.relname IN (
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

    UNION ALL

    SELECT
      'column:' || relation.relname::text || '.' || attribute.attname::text,
      jsonb_build_array(
        'column',
        relation.relname::text,
        attribute.attname::text,
        coalesce(attribute.attacl::text, '<no column ACL>')
      )
    FROM pg_catalog.pg_attribute AS attribute
    JOIN pg_catalog.pg_class AS relation
      ON relation.oid = attribute.attrelid
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
      AND relation.relname IN (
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

    UNION ALL

    SELECT
      'function:' || function_row.proname::text || '('
        || pg_catalog.pg_get_function_identity_arguments(function_row.oid) || ')',
      jsonb_build_array(
        'function',
        function_row.proname::text,
        pg_catalog.pg_get_function_identity_arguments(function_row.oid),
        pg_catalog.pg_get_userbyid(function_row.proowner)::text,
        coalesce(function_row.proacl::text, '<default ACL>')
      )
    FROM pg_catalog.pg_proc AS function_row
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = function_row.pronamespace
    WHERE namespace.nspname = 'public'
      AND function_row.prokind = 'f'
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_depend AS dependency
        WHERE dependency.classid = 'pg_catalog.pg_proc'::regclass
          AND dependency.objid = function_row.oid
          AND dependency.deptype = 'e'
      )

    UNION ALL

    SELECT
      'default_acl:' || pg_catalog.pg_get_userbyid(default_acl.defaclrole)::text
        || ':' || coalesce(default_namespace.nspname::text, '<global>')
        || ':' || default_acl.defaclobjtype::text,
      jsonb_build_array(
        'default_acl',
        pg_catalog.pg_get_userbyid(default_acl.defaclrole)::text,
        coalesce(default_namespace.nspname::text, '<global>'),
        default_acl.defaclobjtype::text,
        default_acl.defaclacl::text
      )
    FROM pg_catalog.pg_default_acl AS default_acl
    LEFT JOIN pg_catalog.pg_namespace AS default_namespace
      ON default_namespace.oid = default_acl.defaclnamespace
    WHERE default_acl.defaclnamespace = 0
       OR default_namespace.nspname = 'public'
  ) AS acl_object
) AS snapshot
ORDER BY snapshot.section_order;
