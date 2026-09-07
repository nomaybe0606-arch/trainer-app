/*
  Migration 31 concurrency qualification: pg_cron pre-install safety gate.

  Run manually only in the Supabase SQL Editor for disposable project
  DELETE-ME-CoachFlow-Rehearsal (ref wawvjwniavdmnzyozlbj), after confirming
  the Dashboard project identity. SQL cannot independently expose that ref.

  This is one read-only SELECT. It does not install pg_cron, create fixtures,
  schedule jobs, invoke user-defined functions, or mutate any ledger/data.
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
    ('20260809170000', 27), ('20260812120000', 28)
), remote_ledger AS (
  SELECT migration.version::text AS version
  FROM supabase_migrations.schema_migrations AS migration
), ledger_state AS (
  SELECT
    count(*)::bigint AS ledger_count,
    min(version) AS first_version,
    max(version) AS last_version,
    count(*) FILTER (WHERE version = '20260904130000')::bigint
      AS migration_31_count,
    NOT EXISTS (
      (SELECT version FROM remote_ledger
       EXCEPT SELECT version FROM expected_ledger)
      UNION ALL
      (SELECT version FROM expected_ledger
       EXCEPT SELECT version FROM remote_ledger)
    ) AS exact_1_to_28,
    pg_catalog.md5(coalesce(string_agg(version, '' ORDER BY version), ''))
      AS fingerprint
  FROM remote_ledger
), extension_state AS (
  SELECT
    available.name IS NOT NULL AS available,
    installed.oid IS NOT NULL AS installed,
    available.default_version,
    installed.extversion AS installed_version,
    namespace.nspname AS installed_schema,
    CASE
      WHEN available.default_version ~ '^[0-9]+\.[0-9]+'
      THEN split_part(available.default_version, '.', 1)::integer > 1
        OR (
          split_part(available.default_version, '.', 1)::integer = 1
          AND split_part(available.default_version, '.', 2)::integer >= 5
        )
      ELSE false
    END AS seconds_interval_available
  FROM (SELECT 1) AS singleton
  LEFT JOIN pg_catalog.pg_available_extensions AS available
    ON available.name = 'pg_cron'
  LEFT JOIN pg_catalog.pg_extension AS installed
    ON installed.extname = 'pg_cron'
  LEFT JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = installed.extnamespace
), installed_extension_baseline AS (
  SELECT
    count(*)::bigint AS extension_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        extension.extname,
        extension.extversion,
        namespace.nspname,
        owner_role.rolname
      )::text), '' ORDER BY extension.extname
    ), '')) AS fingerprint
  FROM pg_catalog.pg_extension AS extension
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = extension.extnamespace
  JOIN pg_catalog.pg_roles AS owner_role
    ON owner_role.oid = extension.extowner
), reserved_object AS (
  SELECT 'schema'::text AS object_type, namespace.nspname AS identity
  FROM pg_catalog.pg_namespace AS namespace
  WHERE namespace.nspname IN ('cron', 'phase1c_m31_concurrency')

  UNION ALL

  SELECT relation.relkind::text,
    namespace.nspname || '.' || relation.relname
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE relation.relname LIKE 'phase1c_m31_concurrency%'

  UNION ALL

  SELECT 'function',
    namespace.nspname || '.' || procedure_row.proname
  FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = procedure_row.pronamespace
  WHERE procedure_row.proname LIKE 'phase1c_m31_concurrency%'
), fixture_residue AS (
  SELECT 'public.exercise_library'::text AS source, count(*)::bigint AS rows
  FROM public.exercise_library
  WHERE id::text LIKE 'c1310000-%'

  UNION ALL

  SELECT 'auth.users', count(*)::bigint
  FROM auth.users
  WHERE id::text LIKE 'c1310000-%'
), cron_setting AS (
  SELECT
    count(*)::bigint AS observed_count,
    max(setting) FILTER (WHERE name = 'cron.database_name') AS database_name,
    max(setting) FILTER (WHERE name = 'cron.use_background_workers')
      AS use_background_workers,
    max(setting) FILTER (WHERE name = 'cron.max_running_jobs')
      AS max_running_jobs,
    max(setting) FILTER (WHERE name = 'cron.launch_active_jobs')
      AS launch_active_jobs,
    max(setting) FILTER (WHERE name = 'cron.log_run') AS log_run,
    max(setting) FILTER (WHERE name = 'cron.enable_superuser_jobs')
      AS enable_superuser_jobs,
    max(setting) FILTER (WHERE name = 'cron.host') AS cron_host,
    current_setting('shared_preload_libraries', true) AS preload_libraries
  FROM pg_catalog.pg_settings
  WHERE name IN (
    'cron.database_name', 'cron.use_background_workers',
    'cron.max_running_jobs', 'cron.launch_active_jobs', 'cron.log_run',
    'cron.enable_superuser_jobs', 'cron.host'
  )
), scheduler_state AS (
  SELECT
    count(*)::bigint AS scheduler_count,
    coalesce(jsonb_agg(jsonb_build_object(
      'pid', activity.pid,
      'application_name', activity.application_name,
      'backend_type', activity.backend_type,
      'state', activity.state
    ) ORDER BY activity.pid), '[]'::jsonb) AS schedulers
  FROM pg_catalog.pg_stat_activity AS activity
  WHERE activity.application_name ILIKE 'pg_cron scheduler%'
), role_state AS (
  SELECT
    role_row.rolname,
    role_row.rolsuper,
    role_row.rolbypassrls,
    relation.relowner = role_row.oid AS owns_exercise_library,
    pg_catalog.has_database_privilege(
      current_user, current_database(), 'CREATE'
    ) AS database_create,
    pg_catalog.has_language_privilege(
      current_user, 'plpgsql', 'USAGE'
    ) AS plpgsql_usage,
    pg_catalog.has_table_privilege(
      current_user, 'public.exercise_library',
      'SELECT,INSERT,UPDATE,DELETE,TRIGGER'
    ) AS exercise_privileges
  FROM pg_catalog.pg_roles AS role_row
  CROSS JOIN pg_catalog.pg_class AS relation
  WHERE role_row.rolname = current_user
    AND relation.oid = 'public.exercise_library'::regclass
), extension_ddl_event_trigger AS (
  SELECT
    event_trigger.evtname,
    event_trigger.evtevent,
    event_trigger.evtenabled,
    event_trigger.evttags,
    procedure_row.oid::regprocedure::text AS function_signature,
    pg_catalog.md5(pg_catalog.pg_get_functiondef(procedure_row.oid))
      AS function_fingerprint
  FROM pg_catalog.pg_event_trigger AS event_trigger
  JOIN pg_catalog.pg_proc AS procedure_row
    ON procedure_row.oid = event_trigger.evtfoid
  WHERE event_trigger.evtenabled IN ('O', 'A')
    AND event_trigger.evtevent IN ('ddl_command_start', 'ddl_command_end')
    AND (
      event_trigger.evttags IS NULL
      OR 'CREATE EXTENSION' = ANY(event_trigger.evttags)
      OR 'DROP EXTENSION' = ANY(event_trigger.evttags)
    )
), validator_state AS (
  SELECT
    count(*)::bigint AS function_count,
    coalesce(bool_and(
      procedure_row.prosecdef
      AND procedure_row.proconfig = ARRAY['search_path=pg_catalog']::text[]
    ), false) AS hardened
  FROM pg_catalog.pg_proc AS procedure_row
  WHERE procedure_row.oid =
    to_regprocedure('public.validate_exercise_similarity_target()')
), trigger_state AS (
  SELECT
    count(*) FILTER (WHERE NOT trigger_row.tgisinternal)::bigint
      AS user_trigger_count,
    count(*) FILTER (
      WHERE NOT trigger_row.tgisinternal
        AND trigger_row.tgname = 'validate_exercise_similarity_target'
        AND trigger_row.tgenabled IN ('O', 'A')
        AND trigger_row.tgfoid =
          to_regprocedure('public.validate_exercise_similarity_target()')
    )::bigint AS validator_trigger_count
  FROM pg_catalog.pg_trigger AS trigger_row
  WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass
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
    (
      source.similar_exercise_id IS NOT NULL
      AND NOT (
        source.trainer_id IS NOT NULL
        AND source.is_custom
        AND source.similar_exercise_id IS DISTINCT FROM source.id
        AND target.trainer_id IS NULL
        AND NOT target.is_custom
      )
    ) AS invalid
  FROM public.exercise_library AS source
  LEFT JOIN public.exercise_library AS target
    ON target.id = source.similar_exercise_id
), similarity_baseline AS (
  SELECT
    count(*)::bigint AS row_count,
    count(*) FILTER (WHERE invalid)::bigint AS invalid_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        id, trainer_id, is_custom, is_archived, similar_exercise_id,
        target_trainer_id, target_is_custom, target_is_archived
      )::text), '' ORDER BY id
    ), '')) AS fingerprint
  FROM similarity_state
), policy_baseline AS (
  SELECT
    count(*) FILTER (
      WHERE policy.tablename = 'exercise_library'
    )::bigint AS migration_29_exercise_policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.policyname, policy.permissive, to_jsonb(policy.roles),
        policy.cmd, policy.qual, policy.with_check
      )::text), '' ORDER BY policy.policyname, policy.cmd
    ) FILTER (WHERE policy.tablename = 'exercise_library'), ''))
      AS migration_29_exercise_fingerprint,
    count(*) FILTER (
      WHERE policy.tablename IN (
        'workouts', 'workout_exercises', 'trainer_hidden_exercises'
      )
    )::bigint AS migration_30_policy_count,
    pg_catalog.md5(coalesce(string_agg(
      pg_catalog.md5(jsonb_build_array(
        policy.tablename, policy.policyname, policy.permissive,
        to_jsonb(policy.roles), policy.cmd, policy.qual, policy.with_check
      )::text), '' ORDER BY policy.tablename, policy.policyname
    ) FILTER (WHERE policy.tablename IN (
      'workouts', 'workout_exercises', 'trainer_hidden_exercises'
    )), '')) AS migration_30_fingerprint
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
), gate AS (
  SELECT
    extension.available
      AND NOT extension.installed
      AND extension.seconds_interval_available AS extension_clean,
    NOT EXISTS (SELECT 1 FROM reserved_object)
      AND NOT EXISTS (
        SELECT 1 FROM fixture_residue WHERE rows <> 0
      ) AS artifacts_clean,
    settings.observed_count = 7
      AND settings.database_name = current_database()
      AND coalesce(settings.max_running_jobs, '0')::integer >= 2
      AND settings.launch_active_jobs = 'on'
      AND settings.log_run = 'on'
      AND scheduler.scheduler_count = 1 AS runtime_ready,
    role_state.rolname = 'postgres'
      AND role_state.database_create
      AND role_state.plpgsql_usage
      AND role_state.exercise_privileges
      AND (
        role_state.rolsuper OR role_state.rolbypassrls
        OR role_state.owns_exercise_library
      ) AS role_ready,
    NOT EXISTS (SELECT 1 FROM extension_ddl_event_trigger)
      AS ddl_side_effects_clear,
    ledger.exact_1_to_28
      AND ledger.migration_31_count = 0 AS ledger_unchanged,
    validator.function_count = 1
      AND validator.hardened
      AND triggers.user_trigger_count = 2
      AND triggers.validator_trigger_count = 1
      AND similarity.invalid_count = 0
      AND policies.migration_29_exercise_policy_count = 4
      AND policies.migration_29_exercise_fingerprint =
        'ba1c89f91824395a74e270bc98c324b5'
      AND policies.migration_30_policy_count = 12
      AND policies.migration_30_fingerprint =
        'ea0184ded73e8ffc416946ef82e27d28'
      AS factual_state_ready
  FROM extension_state AS extension
  CROSS JOIN cron_setting AS settings
  CROSS JOIN scheduler_state AS scheduler
  CROSS JOIN role_state
  CROSS JOIN ledger_state AS ledger
  CROSS JOIN validator_state AS validator
  CROSS JOIN trigger_state AS triggers
  CROSS JOIN similarity_baseline AS similarity
  CROSS JOIN policy_baseline AS policies
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_operator_target_identity_gate'::text AS checkpoint,
    1::bigint AS object_count,
    0::bigint AS invalid_count,
    true AS passed,
    jsonb_build_object(
      'current_database', current_database(),
      'current_user', current_user,
      'backend_pid', pg_backend_pid(),
      'server_version', current_setting('server_version'),
      'required_dashboard_project', 'DELETE-ME-CoachFlow-Rehearsal',
      'required_project_ref', 'wawvjwniavdmnzyozlbj',
      'production_ref_forbidden', 'hcmkxgdavtxeeekvucis',
      'warning', 'project ref is not independently visible from SQL; operator confirmation remains mandatory'
    ) AS details

  UNION ALL

  SELECT
    2, '02_pg_cron_available_but_not_installed',
    (extension.available::integer + extension.installed::integer)::bigint,
    CASE WHEN gate.extension_clean THEN 0 ELSE 1 END::bigint,
    gate.extension_clean,
    jsonb_build_object(
      'available', extension.available,
      'installed', extension.installed,
      'default_version', extension.default_version,
      'installed_version', extension.installed_version,
      'installed_schema', extension.installed_schema,
      'seconds_interval_available', extension.seconds_interval_available,
      'required_install_form_if_later_authorized', 'CREATE EXTENSION pg_cron',
      'install_not_authorized_by_this_result', true
    )
  FROM extension_state AS extension CROSS JOIN gate

  UNION ALL

  SELECT
    3, '03_reserved_names_and_fixture_baseline_clean',
    ((SELECT count(*) FROM reserved_object)
      + (SELECT coalesce(sum(rows), 0) FROM fixture_residue))::bigint,
    ((SELECT count(*) FROM reserved_object)
      + (SELECT coalesce(sum(rows), 0) FROM fixture_residue))::bigint,
    gate.artifacts_clean,
    jsonb_build_object(
      'reserved_objects', coalesce((SELECT jsonb_agg(
        jsonb_build_object('type', object_type, 'identity', identity)
        ORDER BY object_type, identity
      ) FROM reserved_object), '[]'::jsonb),
      'fixture_residue', (SELECT jsonb_object_agg(source, rows ORDER BY source)
        FROM fixture_residue),
      'reserved_helper_schema', 'phase1c_m31_concurrency'
    )
  FROM gate

  UNION ALL

  SELECT
    4, '04_preloaded_scheduler_and_parallel_capacity',
    scheduler.scheduler_count,
    CASE WHEN gate.runtime_ready THEN 0 ELSE 1 END::bigint,
    gate.runtime_ready,
    jsonb_build_object(
      'settings_observed', settings.observed_count,
      'cron_database_name', settings.database_name,
      'current_database', current_database(),
      'use_background_workers', settings.use_background_workers,
      'max_running_jobs', settings.max_running_jobs,
      'launch_active_jobs', settings.launch_active_jobs,
      'log_run', settings.log_run,
      'enable_superuser_jobs', settings.enable_superuser_jobs,
      'cron_host', settings.cron_host,
      'shared_preload_libraries', settings.preload_libraries,
      'schedulers', scheduler.schedulers
    )
  FROM cron_setting AS settings
  CROSS JOIN scheduler_state AS scheduler
  CROSS JOIN gate

  UNION ALL

  SELECT
    5, '05_installing_role_and_helper_permissions',
    5::bigint,
    CASE WHEN gate.role_ready THEN 0 ELSE 1 END::bigint,
    gate.role_ready,
    jsonb_build_object(
      'role', role_state.rolname,
      'superuser', role_state.rolsuper,
      'bypass_rls', role_state.rolbypassrls,
      'owns_exercise_library', role_state.owns_exercise_library,
      'database_create', role_state.database_create,
      'plpgsql_usage', role_state.plpgsql_usage,
      'exercise_privileges', role_state.exercise_privileges,
      'note', 'catalog checks cannot prove CREATE EXTENSION delegation; a later separately authorized guarded install must still fail closed on SQL error'
    )
  FROM role_state CROSS JOIN gate

  UNION ALL

  SELECT
    6, '06_extension_ddl_event_trigger_side_effect_gate',
    (SELECT count(*) FROM extension_ddl_event_trigger)::bigint,
    (SELECT count(*) FROM extension_ddl_event_trigger)::bigint,
    gate.ddl_side_effects_clear,
    jsonb_build_object(
      'handlers', coalesce((SELECT jsonb_agg(to_jsonb(handler)
        ORDER BY handler.evtname) FROM extension_ddl_event_trigger AS handler),
        '[]'::jsonb),
      'on_failure', 'STOP for explicit review; do not install or disable event triggers'
    )
  FROM gate

  UNION ALL

  SELECT
    7, '07_ledger_and_factual_migrations_29_to_31_baseline',
    similarity.row_count,
    (similarity.invalid_count
      + CASE WHEN gate.ledger_unchanged THEN 0 ELSE 1 END
      + CASE WHEN gate.factual_state_ready THEN 0 ELSE 1 END)::bigint,
    gate.ledger_unchanged AND gate.factual_state_ready,
    jsonb_build_object(
      'ledger_count', ledger.ledger_count,
      'ledger_first', ledger.first_version,
      'ledger_last', ledger.last_version,
      'ledger_exact_1_to_28', ledger.exact_1_to_28,
      'migration_31_ledger_count', ledger.migration_31_count,
      'ledger_fingerprint', ledger.fingerprint,
      'validator_function_count', validator.function_count,
      'validator_hardened', validator.hardened,
      'user_trigger_count', triggers.user_trigger_count,
      'validator_trigger_count', triggers.validator_trigger_count,
      'similarity_row_count', similarity.row_count,
      'invalid_similarity_count', similarity.invalid_count,
      'similarity_data_fingerprint', similarity.fingerprint,
      'migration_29_exercise_policy_count',
        policies.migration_29_exercise_policy_count,
      'migration_29_exercise_policy_fingerprint',
        policies.migration_29_exercise_fingerprint,
      'migration_30_policy_count', policies.migration_30_policy_count,
      'migration_30_policy_fingerprint', policies.migration_30_fingerprint,
      'installed_extension_count', extensions.extension_count,
      'installed_extension_fingerprint', extensions.fingerprint,
      'required_separate_check', 'run 20260904130000_similar_exercise_postapply.sql and require 6/6 PASS immediately before any install'
    )
  FROM ledger_state AS ledger
  CROSS JOIN validator_state AS validator
  CROSS JOIN trigger_state AS triggers
  CROSS JOIN similarity_baseline AS similarity
  CROSS JOIN policy_baseline AS policies
  CROSS JOIN installed_extension_baseline AS extensions
  CROSS JOIN gate
)
SELECT
  checkpoint,
  object_count,
  invalid_count,
  passed,
  details,
  bool_and(passed) OVER () AS preinstall_go
FROM checkpoint
ORDER BY checkpoint_order;
