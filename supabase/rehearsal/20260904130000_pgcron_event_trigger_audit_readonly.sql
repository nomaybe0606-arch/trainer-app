/*
  Migration 31 concurrency qualification: read-only event-trigger audit.

  Run manually only in the Supabase SQL Editor for disposable project
  DELETE-ME-CoachFlow-Rehearsal (ref wawvjwniavdmnzyozlbj), after confirming
  the Dashboard project identity. Production hcmkxgdavtxeeekvucis is forbidden.

  This is one catalog-only SELECT. It does not invoke an event-trigger handler,
  install/drop an extension, disable a trigger, create fixtures, or write data.

  Scope includes the ddl_command_start/end handlers detected by the previous
  gate and every enabled sql_drop handler that can observe DROP EXTENSION.
*/

WITH known_supabase_hook(
  trigger_name, function_schema, function_name, expected_event
) AS (
  VALUES
    ('issue_pg_cron_access'::text, 'extensions'::text,
     'grant_pg_cron_access'::text, 'ddl_command_end'::text),
    ('issue_pg_graphql_access', 'extensions',
     'grant_pg_graphql_access', 'ddl_command_end'),
    ('issue_pg_net_access', 'extensions',
     'grant_pg_net_access', 'ddl_command_end'),
    ('pgrst_ddl_watch', 'extensions', 'pgrst_ddl_watch', 'ddl_command_end'),
    ('pgrst_drop_watch', 'extensions', 'pgrst_drop_watch', 'sql_drop'),
    ('issue_graphql_placeholder', 'extensions',
     'set_graphql_placeholder', 'sql_drop'),
    ('graphql_watch_ddl', 'graphql',
     'increment_schema_version', 'ddl_command_end'),
    ('graphql_watch_drop', 'graphql',
     'increment_schema_version', 'sql_drop')
), relevant_event_trigger AS (
  SELECT
    event_trigger.oid,
    event_trigger.evtname::text AS trigger_name,
    event_trigger.evtevent::text AS event_type,
    event_trigger.evtenabled,
    event_trigger.evttags,
    event_trigger.evtowner,
    event_trigger.evtfoid,
    event_trigger.evtevent IN ('ddl_command_start', 'ddl_command_end')
      AND (
        event_trigger.evttags IS NULL
        OR 'CREATE EXTENSION' = ANY(event_trigger.evttags)
        OR 'DROP EXTENSION' = ANY(event_trigger.evttags)
      ) AS detected_by_preinstall_checkpoint_06,
    CASE
      WHEN event_trigger.evtevent IN ('ddl_command_start', 'ddl_command_end')
        AND (
          event_trigger.evttags IS NULL
          OR 'CREATE EXTENSION' = ANY(event_trigger.evttags)
        )
        THEN true
      ELSE false
    END AS fires_for_create_extension,
    CASE
      WHEN event_trigger.evtevent IN ('ddl_command_start', 'ddl_command_end')
        AND (
          event_trigger.evttags IS NULL
          OR 'DROP EXTENSION' = ANY(event_trigger.evttags)
        )
        THEN true
      WHEN event_trigger.evtevent = 'sql_drop'
        AND (
          event_trigger.evttags IS NULL
          OR 'DROP EXTENSION' = ANY(event_trigger.evttags)
        )
        THEN true
      ELSE false
    END AS fires_for_drop_extension
  FROM pg_catalog.pg_event_trigger AS event_trigger
  WHERE event_trigger.evtenabled IN ('O', 'A')
    AND (
      (
        event_trigger.evtevent IN ('ddl_command_start', 'ddl_command_end')
        AND (
          event_trigger.evttags IS NULL
          OR 'CREATE EXTENSION' = ANY(event_trigger.evttags)
          OR 'DROP EXTENSION' = ANY(event_trigger.evttags)
        )
      )
      OR (
        event_trigger.evtevent = 'sql_drop'
        AND (
          event_trigger.evttags IS NULL
          OR 'DROP EXTENSION' = ANY(event_trigger.evttags)
        )
      )
    )
), handler AS (
  SELECT
    trigger_row.*,
    trigger_owner.rolname::text AS trigger_owner,
    function_namespace.nspname::text AS function_schema,
    procedure_row.proname::text AS function_name,
    pg_catalog.pg_get_function_identity_arguments(procedure_row.oid)
      AS function_arguments,
    procedure_row.oid::regprocedure::text AS function_signature,
    procedure_row.proowner AS function_owner_oid,
    function_owner.rolname::text AS function_owner,
    language.lanname::text AS function_language,
    procedure_row.prosecdef AS security_definer,
    procedure_row.proleakproof AS leakproof,
    procedure_row.provolatile,
    procedure_row.proparallel,
    procedure_row.proconfig,
    procedure_row.proacl,
    pg_catalog.obj_description(trigger_row.oid, 'pg_event_trigger')
      AS trigger_comment,
    pg_catalog.obj_description(procedure_row.oid, 'pg_proc')
      AS function_comment,
    pg_catalog.pg_get_functiondef(procedure_row.oid) AS function_definition,
    pg_catalog.md5(pg_catalog.pg_get_functiondef(procedure_row.oid))
      AS function_definition_fingerprint,
    known.trigger_name IS NOT NULL AS matches_known_supabase_hook_identity
  FROM relevant_event_trigger AS trigger_row
  JOIN pg_catalog.pg_roles AS trigger_owner
    ON trigger_owner.oid = trigger_row.evtowner
  JOIN pg_catalog.pg_proc AS procedure_row
    ON procedure_row.oid = trigger_row.evtfoid
  JOIN pg_catalog.pg_namespace AS function_namespace
    ON function_namespace.oid = procedure_row.pronamespace
  JOIN pg_catalog.pg_roles AS function_owner
    ON function_owner.oid = procedure_row.proowner
  JOIN pg_catalog.pg_language AS language
    ON language.oid = procedure_row.prolang
  LEFT JOIN known_supabase_hook AS known
    ON known.trigger_name = trigger_row.trigger_name
   AND known.function_schema = function_namespace.nspname
   AND known.function_name = procedure_row.proname
   AND known.expected_event = trigger_row.event_type
), handler_acl AS (
  SELECT
    handler.oid AS trigger_oid,
    coalesce(grantee_role.rolname, 'PUBLIC') AS grantee,
    privilege.privilege_type,
    privilege.is_grantable,
    grantor_role.rolname AS grantor
  FROM handler
  CROSS JOIN LATERAL pg_catalog.aclexplode(coalesce(
    handler.proacl,
    pg_catalog.acldefault('f', handler.function_owner_oid)
  )) AS privilege
  LEFT JOIN pg_catalog.pg_roles AS grantee_role
    ON grantee_role.oid = privilege.grantee
  LEFT JOIN pg_catalog.pg_roles AS grantor_role
    ON grantor_role.oid = privilege.grantor
), extension_membership AS (
  SELECT
    handler.oid AS trigger_oid,
    jsonb_build_object(
      'member_object', pg_catalog.pg_describe_object(
        dependency.classid, dependency.objid, dependency.objsubid
      ),
      'extension', extension.extname,
      'dependency_type', dependency.deptype
    ) AS membership
  FROM handler
  JOIN pg_catalog.pg_depend AS dependency
    ON (
      (dependency.classid = 'pg_catalog.pg_event_trigger'::regclass
        AND dependency.objid = handler.oid)
      OR
      (dependency.classid = 'pg_catalog.pg_proc'::regclass
        AND dependency.objid = handler.evtfoid)
    )
   AND dependency.refclassid = 'pg_catalog.pg_extension'::regclass
   AND dependency.deptype = 'e'
  JOIN pg_catalog.pg_extension AS extension
    ON extension.oid = dependency.refobjid
), direct_dependency AS (
  SELECT DISTINCT
    handler.oid AS trigger_oid,
    dependency.deptype,
    pg_catalog.pg_describe_object(
      dependency.refclassid, dependency.refobjid, dependency.refobjsubid
    ) AS referenced_object
  FROM handler
  JOIN pg_catalog.pg_depend AS dependency
    ON dependency.classid = 'pg_catalog.pg_proc'::regclass
   AND dependency.objid = handler.evtfoid
  WHERE dependency.refclassid <> 'pg_catalog.pg_authid'::regclass
    AND NOT (
      dependency.refclassid = 'pg_catalog.pg_extension'::regclass
      AND dependency.deptype = 'e'
    )
), static_indicator AS (
  SELECT
    handler.oid AS trigger_oid,
    jsonb_build_object(
      'grant_or_revoke', handler.function_definition ~* '\m(GRANT|REVOKE)\M',
      'alter_default_privileges',
        handler.function_definition ~* '\mALTER\s+DEFAULT\s+PRIVILEGES\M',
      'role_or_membership_change',
        handler.function_definition ~* '\m(CREATE|ALTER|DROP)\s+ROLE\M'
        OR handler.function_definition ~* '\m(GRANT|REVOKE)\M.+\mTO\M',
      'schema_change',
        handler.function_definition ~* '\m(CREATE|ALTER|DROP)\s+SCHEMA\M',
      'extension_change',
        handler.function_definition ~* '\m(CREATE|ALTER|DROP)\s+EXTENSION\M',
      'table_dml',
        handler.function_definition ~* '\m(INSERT|UPDATE|DELETE|MERGE)\M',
      'dynamic_sql', handler.function_definition ~* '\mEXECUTE\M',
      'notify', handler.function_definition ~* '\mNOTIFY\M'
        OR handler.function_definition ~* '\mpg_notify\M',
      'http_or_network_tokens',
        handler.function_definition ~* '\m(http|https|net|webhook)\M',
      'event_command_introspection',
        handler.function_definition ~* '\mpg_event_trigger_ddl_commands\M',
      'dropped_object_introspection',
        handler.function_definition ~* '\mpg_event_trigger_dropped_objects\M'
    ) AS indicators
  FROM handler
), platform_baseline AS (
  SELECT jsonb_build_object(
    'database', current_database(),
    'current_user', current_user,
    'backend_pid', pg_backend_pid(),
    'extension_count', (
      SELECT count(*) FROM pg_catalog.pg_extension
    ),
    'extension_fingerprint', (
      SELECT pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          extension.extname, extension.extversion,
          namespace.nspname, owner_role.rolname
        )::text), '' ORDER BY extension.extname
      ), ''))
      FROM pg_catalog.pg_extension AS extension
      JOIN pg_catalog.pg_namespace AS namespace
        ON namespace.oid = extension.extnamespace
      JOIN pg_catalog.pg_roles AS owner_role
        ON owner_role.oid = extension.extowner
    ),
    'namespace_count', (
      SELECT count(*) FROM pg_catalog.pg_namespace
    ),
    'namespace_owner_acl_fingerprint', (
      SELECT pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          namespace.nspname, owner_role.rolname, namespace.nspacl
        )::text), '' ORDER BY namespace.nspname
      ), ''))
      FROM pg_catalog.pg_namespace AS namespace
      JOIN pg_catalog.pg_roles AS owner_role
        ON owner_role.oid = namespace.nspowner
    ),
    'default_acl_count', (
      SELECT count(*) FROM pg_catalog.pg_default_acl
    ),
    'default_acl_fingerprint', (
      SELECT pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          owner_role.rolname,
          coalesce(namespace.nspname, ''),
          default_acl.defaclobjtype,
          default_acl.defaclacl
        )::text), '' ORDER BY owner_role.rolname,
          coalesce(namespace.nspname, ''), default_acl.defaclobjtype
      ), ''))
      FROM pg_catalog.pg_default_acl AS default_acl
      JOIN pg_catalog.pg_roles AS owner_role
        ON owner_role.oid = default_acl.defaclrole
      LEFT JOIN pg_catalog.pg_namespace AS namespace
        ON namespace.oid = default_acl.defaclnamespace
    ),
    'role_count', (
      SELECT count(*) FROM pg_catalog.pg_roles
    ),
    'role_attribute_fingerprint', (
      SELECT pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          role_row.rolname, role_row.rolsuper, role_row.rolinherit,
          role_row.rolcreaterole, role_row.rolcreatedb,
          role_row.rolcanlogin, role_row.rolreplication,
          role_row.rolbypassrls, role_row.rolconfig
        )::text), '' ORDER BY role_row.rolname
      ), ''))
      FROM pg_catalog.pg_roles AS role_row
    ),
    'role_membership_count', (
      SELECT count(*) FROM pg_catalog.pg_auth_members
    ),
    'role_membership_fingerprint', (
      SELECT pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          granted_role.rolname, member_role.rolname,
          grantor_role.rolname, membership.admin_option
        )::text), '' ORDER BY granted_role.rolname,
          member_role.rolname, grantor_role.rolname
      ), ''))
      FROM pg_catalog.pg_auth_members AS membership
      JOIN pg_catalog.pg_roles AS granted_role
        ON granted_role.oid = membership.roleid
      JOIN pg_catalog.pg_roles AS member_role
        ON member_role.oid = membership.member
      JOIN pg_catalog.pg_roles AS grantor_role
        ON grantor_role.oid = membership.grantor
    ),
    'event_trigger_count', (
      SELECT count(*) FROM pg_catalog.pg_event_trigger
    ),
    'event_trigger_fingerprint', (
      SELECT pg_catalog.md5(coalesce(string_agg(
        pg_catalog.md5(jsonb_build_array(
          event_trigger.evtname, event_trigger.evtevent,
          event_trigger.evtenabled, event_trigger.evttags,
          owner_role.rolname,
          procedure_row.oid::regprocedure::text,
          pg_catalog.md5(pg_catalog.pg_get_functiondef(procedure_row.oid))
        )::text), '' ORDER BY event_trigger.evtname
      ), ''))
      FROM pg_catalog.pg_event_trigger AS event_trigger
      JOIN pg_catalog.pg_roles AS owner_role
        ON owner_role.oid = event_trigger.evtowner
      JOIN pg_catalog.pg_proc AS procedure_row
        ON procedure_row.oid = event_trigger.evtfoid
    ),
    'pg_cron_installed', EXISTS (
      SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_cron'
    ),
    'cron_schema_present', to_regnamespace('cron') IS NOT NULL,
    'required_project_ref', 'wawvjwniavdmnzyozlbj',
    'forbidden_production_ref', 'hcmkxgdavtxeeekvucis'
  ) AS details
), output AS (
  SELECT
    0 AS record_order,
    'audit_summary'::text AS record_kind,
    NULL::text AS trigger_name,
    NULL::text AS event_type,
    NULL::text[] AS tags,
    NULL::text AS trigger_owner,
    NULL::text AS function_signature,
    NULL::text AS function_owner,
    NULL::boolean AS matches_known_supabase_hook_identity,
    jsonb_build_object(
      'checkpoint_06_handler_count', count(*) FILTER (
        WHERE detected_by_preinstall_checkpoint_06
      ),
      'all_create_extension_handler_count', count(*) FILTER (
        WHERE fires_for_create_extension
      ),
      'all_drop_extension_handler_count', count(*) FILTER (
        WHERE fires_for_drop_extension
      ),
      'additional_sql_drop_handler_count', count(*) FILTER (
        WHERE event_type = 'sql_drop'
      ),
      'baseline', (SELECT details FROM platform_baseline),
      'provenance_warning',
        'catalogs do not record whether SQL was platform- or project-authored; identity match is supporting evidence only and definitions must be reviewed'
    ) AS evidence,
    NULL::text AS function_definition
  FROM handler

  UNION ALL

  SELECT
    row_number() OVER (ORDER BY handler.trigger_name)::integer,
    CASE
      WHEN handler.detected_by_preinstall_checkpoint_06
        THEN 'checkpoint_06_handler'
      ELSE 'additional_drop_handler'
    END,
    handler.trigger_name,
    handler.event_type,
    handler.evttags,
    handler.trigger_owner,
    handler.function_signature,
    handler.function_owner,
    handler.matches_known_supabase_hook_identity,
    jsonb_build_object(
      'enabled_mode', handler.evtenabled,
      'fires_for_create_extension', handler.fires_for_create_extension,
      'fires_for_drop_extension', handler.fires_for_drop_extension,
      'function_schema', handler.function_schema,
      'function_name', handler.function_name,
      'function_arguments', handler.function_arguments,
      'language', handler.function_language,
      'security_definer', handler.security_definer,
      'leakproof', handler.leakproof,
      'volatility', handler.provolatile,
      'parallel_safety', handler.proparallel,
      'proconfig', to_jsonb(handler.proconfig),
      'trigger_comment', handler.trigger_comment,
      'function_comment', handler.function_comment,
      'function_definition_fingerprint',
        handler.function_definition_fingerprint,
      'function_acl', coalesce((
        SELECT jsonb_agg(to_jsonb(acl_row)
          ORDER BY acl_row.grantee, acl_row.privilege_type)
        FROM handler_acl AS acl_row
        WHERE acl_row.trigger_oid = handler.oid
      ), '[]'::jsonb),
      'extension_membership', coalesce((
        SELECT jsonb_agg(
          extension_row.membership ORDER BY extension_row.membership::text
        )
        FROM extension_membership AS extension_row
        WHERE extension_row.trigger_oid = handler.oid
      ), '[]'::jsonb),
      'catalog_recorded_direct_dependencies', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'dependency_type', dependency.deptype,
          'referenced_object', dependency.referenced_object
        ) ORDER BY dependency.referenced_object)
        FROM direct_dependency AS dependency
        WHERE dependency.trigger_oid = handler.oid
      ), '[]'::jsonb),
      'static_side_effect_indicators', indicator.indicators,
      'classification', CASE
        WHEN handler.matches_known_supabase_hook_identity
          AND handler.trigger_owner = 'supabase_admin'
          AND handler.function_owner = 'supabase_admin'
          THEN 'matches known Supabase platform hook identity/owners; definition comparison still required'
        WHEN handler.matches_known_supabase_hook_identity
          THEN 'known Supabase hook name pair but owner drift; NOT PROVEN'
        ELSE 'unknown or project-specific identity; NOT PROVEN'
      END
    ),
    handler.function_definition
  FROM handler
  JOIN static_indicator AS indicator
    ON indicator.trigger_oid = handler.oid
)
SELECT
  record_kind,
  trigger_name,
  event_type,
  tags,
  trigger_owner,
  function_signature,
  function_owner,
  matches_known_supabase_hook_identity,
  evidence,
  function_definition
FROM output
ORDER BY record_order, trigger_name;
