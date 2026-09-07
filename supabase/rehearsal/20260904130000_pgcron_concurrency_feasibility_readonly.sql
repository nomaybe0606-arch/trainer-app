/*
  Migration 31 server-side concurrency STEP 1: read-only pg_cron feasibility.

  Run manually only in the Supabase SQL Editor for disposable project
  DELETE-ME-CoachFlow-Rehearsal (ref wawvjwniavdmnzyozlbj), after confirming
  the Dashboard project identity. SQL cannot independently expose that ref.

  This statement reads catalogs only. It does not create/enable pg_cron,
  schedule jobs, create fixtures, call user-defined functions, or write data.
*/

WITH extension_state AS (
  SELECT
    available.name IS NOT NULL AS available,
    installed.oid IS NOT NULL AS installed,
    available.default_version,
    installed.extversion AS installed_version,
    namespace.nspname AS installed_schema,
    to_regnamespace('cron') IS NOT NULL AS cron_schema_present,
    CASE
      WHEN installed.extversion ~ '^[0-9]+\.[0-9]+'
      THEN split_part(installed.extversion, '.', 1)::integer > 1
        OR (
          split_part(installed.extversion, '.', 1)::integer = 1
          AND split_part(installed.extversion, '.', 2)::integer >= 5
        )
      ELSE false
    END AS supports_seconds_interval
  FROM (SELECT 1) AS singleton
  LEFT JOIN pg_catalog.pg_available_extensions AS available
    ON available.name = 'pg_cron'
  LEFT JOIN pg_catalog.pg_extension AS installed
    ON installed.extname = 'pg_cron'
  LEFT JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = installed.extnamespace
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
    max(setting) FILTER (WHERE name = 'cron.host') AS cron_host
  FROM pg_catalog.pg_settings
  WHERE name IN (
    'cron.database_name',
    'cron.use_background_workers',
    'cron.max_running_jobs',
    'cron.launch_active_jobs',
    'cron.log_run',
    'cron.enable_superuser_jobs',
    'cron.host'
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
), cron_function_state AS (
  SELECT
    to_regprocedure('cron.schedule(text,text,text)') AS schedule_named_oid,
    to_regprocedure('cron.unschedule(text)') AS unschedule_named_oid,
    coalesce(pg_catalog.has_function_privilege(
      current_user,
      to_regprocedure('cron.schedule(text,text,text)'),
      'EXECUTE'
    ), false) AS can_schedule_named,
    coalesce(pg_catalog.has_function_privilege(
      current_user,
      to_regprocedure('cron.unschedule(text)'),
      'EXECUTE'
    ), false) AS can_unschedule_named
), required_cron_column(table_name, column_name) AS (
  VALUES
    ('job'::text, 'jobid'::text),
    ('job', 'schedule'),
    ('job', 'command'),
    ('job', 'database'),
    ('job', 'username'),
    ('job', 'active'),
    ('job', 'jobname'),
    ('job_run_details', 'jobid'),
    ('job_run_details', 'runid'),
    ('job_run_details', 'job_pid'),
    ('job_run_details', 'database'),
    ('job_run_details', 'username'),
    ('job_run_details', 'command'),
    ('job_run_details', 'status'),
    ('job_run_details', 'return_message'),
    ('job_run_details', 'start_time'),
    ('job_run_details', 'end_time')
), missing_cron_column AS (
  SELECT required.table_name, required.column_name
  FROM required_cron_column AS required
  WHERE NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid = to_regclass('cron.' || required.table_name)
      AND attribute.attname = required.column_name
      AND attribute.attnum > 0
      AND NOT attribute.attisdropped
  )
), catalog_access_state AS (
  SELECT
    to_regclass('cron.job') AS job_table,
    to_regclass('cron.job_run_details') AS run_details_table,
    coalesce(pg_catalog.has_table_privilege(
      current_user, to_regclass('cron.job'), 'SELECT'
    ), false) AS can_read_jobs,
    coalesce(pg_catalog.has_table_privilege(
      current_user, to_regclass('cron.job_run_details'), 'SELECT'
    ), false) AS can_read_run_details
), current_role_state AS (
  SELECT
    role_row.rolname,
    role_row.rolsuper,
    role_row.rolbypassrls,
    relation.relowner = role_row.oid AS owns_exercise_library,
    pg_catalog.has_database_privilege(
      current_user, current_database(), 'CREATE'
    ) AS can_create_helper_schema,
    pg_catalog.has_language_privilege(
      current_user, 'plpgsql', 'USAGE'
    ) AS can_use_plpgsql,
    pg_catalog.has_table_privilege(
      current_user, 'public.exercise_library',
      'SELECT,INSERT,UPDATE,DELETE,TRIGGER'
    ) AS exercise_privileges
  FROM pg_catalog.pg_roles AS role_row
  CROSS JOIN pg_catalog.pg_class AS relation
  WHERE role_row.rolname = current_user
    AND relation.oid = 'public.exercise_library'::regclass
), lock_timeout_state AS (
  SELECT
    count(*) = 1 AS present,
    coalesce(bool_and(context = 'user'), false) AS session_settable,
    max(setting) AS current_setting,
    max(unit) AS unit
  FROM pg_catalog.pg_settings
  WHERE name = 'lock_timeout'
), capability AS (
  SELECT
    extension.available
      AND extension.installed
      AND extension.cron_schema_present
      AND extension.supports_seconds_interval AS extension_ok,
    settings.observed_count = 7
      AND settings.database_name = current_database()
      AND settings.max_running_jobs::integer >= 2
      AND settings.launch_active_jobs = 'on'
      AND settings.log_run = 'on'
      AND (
        NOT role_state.rolsuper
        OR settings.enable_superuser_jobs = 'on'
      )
      AND scheduler.scheduler_count = 1 AS scheduler_ok,
    functions.schedule_named_oid IS NOT NULL
      AND functions.unschedule_named_oid IS NOT NULL
      AND functions.can_schedule_named
      AND functions.can_unschedule_named AS functions_ok,
    catalog.job_table IS NOT NULL
      AND catalog.run_details_table IS NOT NULL
      AND catalog.can_read_jobs
      AND catalog.can_read_run_details
      AND NOT EXISTS (SELECT 1 FROM missing_cron_column) AS catalog_ok,
    role_state.exercise_privileges
      AND (
        role_state.rolsuper
        OR role_state.rolbypassrls
        OR role_state.owns_exercise_library
      )
      AND role_state.can_create_helper_schema
      AND role_state.can_use_plpgsql AS privileges_ok,
    timeout.present
      AND timeout.session_settable
      AND current_setting('server_version_num')::integer >= 110000
      AS transaction_and_timeout_ok
  FROM extension_state AS extension
  CROSS JOIN cron_setting AS settings
  CROSS JOIN scheduler_state AS scheduler
  CROSS JOIN cron_function_state AS functions
  CROSS JOIN catalog_access_state AS catalog
  CROSS JOIN current_role_state AS role_state
  CROSS JOIN lock_timeout_state AS timeout
), checkpoint AS (
  SELECT
    1 AS checkpoint_order,
    '01_pg_cron_available_and_already_enabled'::text AS checkpoint,
    (extension.available::integer + extension.installed::integer)::bigint
      AS object_count,
    CASE WHEN capability.extension_ok THEN 0 ELSE 1 END::bigint
      AS invalid_count,
    capability.extension_ok AS passed,
    jsonb_build_object(
      'available', extension.available,
      'installed', extension.installed,
      'default_version', extension.default_version,
      'installed_version', extension.installed_version,
      'installed_schema', extension.installed_schema,
      'cron_schema_present', extension.cron_schema_present,
      'supports_seconds_interval', extension.supports_seconds_interval,
      'if_not_installed',
        'STOP: enabling pg_cron is a persistent change requiring separate authorization'
    ) AS details
  FROM extension_state AS extension
  CROSS JOIN capability

  UNION ALL

  SELECT
    2,
    '02_scheduler_running_and_parallel_capacity',
    scheduler.scheduler_count,
    CASE WHEN capability.scheduler_ok THEN 0 ELSE 1 END::bigint,
    capability.scheduler_ok,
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
      'scheduler_count', scheduler.scheduler_count,
      'schedulers', scheduler.schedulers
    )
  FROM cron_setting AS settings
  CROSS JOIN scheduler_state AS scheduler
  CROSS JOIN capability

  UNION ALL

  SELECT
    3,
    '03_schedule_and_unschedule_acl',
    (functions.schedule_named_oid IS NOT NULL)::integer
      + (functions.unschedule_named_oid IS NOT NULL)::integer,
    CASE WHEN capability.functions_ok THEN 0 ELSE 1 END::bigint,
    capability.functions_ok,
    jsonb_build_object(
      'current_user', current_user,
      'named_schedule_function', functions.schedule_named_oid,
      'named_unschedule_function', functions.unschedule_named_oid,
      'can_schedule_named', functions.can_schedule_named,
      'can_unschedule_named', functions.can_unschedule_named
    )
  FROM cron_function_state AS functions
  CROSS JOIN capability

  UNION ALL

  SELECT
    4,
    '04_job_catalog_and_run_evidence_shape',
    ((catalog.job_table IS NOT NULL)::integer
      + (catalog.run_details_table IS NOT NULL)::integer)::bigint,
    (SELECT count(*) FROM missing_cron_column)::bigint
      + CASE WHEN capability.catalog_ok THEN 0 ELSE 1 END,
    capability.catalog_ok,
    jsonb_build_object(
      'job_table', catalog.job_table,
      'run_details_table', catalog.run_details_table,
      'can_read_jobs', catalog.can_read_jobs,
      'can_read_run_details', catalog.can_read_run_details,
      'missing_columns', coalesce((
        SELECT jsonb_agg(
          table_name || '.' || column_name
          ORDER BY table_name, column_name
        ) FROM missing_cron_column
      ), '[]'::jsonb),
      'custom_evidence_fields_supported', jsonb_build_array(
        'backend_pid', 'started_at', 'ended_at', 'sqlstate',
        'error_message', 'scenario', 'step', 'passed'
      )
    )
  FROM catalog_access_state AS catalog
  CROSS JOIN capability

  UNION ALL

  SELECT
    5,
    '05_helper_and_exercise_permissions',
    5::bigint,
    CASE WHEN capability.privileges_ok THEN 0 ELSE 1 END::bigint,
    capability.privileges_ok,
    jsonb_build_object(
      'role', role_state.rolname,
      'superuser', role_state.rolsuper,
      'bypass_rls', role_state.rolbypassrls,
      'owns_exercise_library', role_state.owns_exercise_library,
      'exercise_select_insert_update_delete_trigger',
        role_state.exercise_privileges,
      'can_create_disposable_helper_schema',
        role_state.can_create_helper_schema,
      'can_use_plpgsql', role_state.can_use_plpgsql
    )
  FROM current_role_state AS role_state
  CROSS JOIN capability

  UNION ALL

  SELECT
    6,
    '06_lock_timeout_and_procedure_coordination',
    3::bigint,
    CASE WHEN capability.transaction_and_timeout_ok THEN 0 ELSE 1 END::bigint,
    capability.transaction_and_timeout_ok,
    jsonb_build_object(
      'lock_timeout_present', timeout.present,
      'lock_timeout_session_settable', timeout.session_settable,
      'current_lock_timeout', timeout.current_setting,
      'server_version_num', current_setting('server_version_num'),
      'coordination_design',
        'two cron CALL jobs, transaction-controlling procedures, session advisory barriers, row locks and caught diagnostics'
    )
  FROM lock_timeout_state AS timeout
  CROSS JOIN capability

  UNION ALL

  SELECT
    7,
    '07_independent_backend_runtime_gate_design',
    2::bigint,
    CASE WHEN (
      capability.extension_ok
      AND capability.scheduler_ok
      AND capability.functions_ok
      AND capability.catalog_ok
      AND capability.privileges_ok
      AND capability.transaction_and_timeout_ok
    ) THEN 0 ELSE 1 END::bigint,
    capability.extension_ok
      AND capability.scheduler_ok
      AND capability.functions_ok
      AND capability.catalog_ok
      AND capability.privileges_ok
      AND capability.transaction_and_timeout_ok,
    jsonb_build_object(
      'worker_model',
        'pg_cron establishes a separate PostgreSQL connection or database worker per running job',
      'runtime_proof_required', jsonb_build_object(
        'worker_a_pid_differs_from_sql_editor', true,
        'worker_b_pid_differs_from_sql_editor', true,
        'worker_a_pid_differs_from_worker_b', true,
        'all_four_scenarios_use_observed_worker_pids', true
      ),
      'deterministic_barrier',
        'session advisory locks coordinate each first writer before the conflicting worker proceeds',
      'note',
        'catalog feasibility is not concurrency qualification; the future harness must fail closed on PID or barrier mismatch'
    )
  FROM capability
)
SELECT
  checkpoint,
  object_count,
  invalid_count,
  passed,
  details,
  bool_and(passed) OVER () AS feasibility_go
FROM checkpoint
ORDER BY checkpoint_order;
