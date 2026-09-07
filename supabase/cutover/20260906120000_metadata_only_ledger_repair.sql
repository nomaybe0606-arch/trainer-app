/*
  CoachFlow production Migration 32 metadata-only ledger repair.

  Run only after the immediate post-apply verifier returns 7/7 PASS.
  Migration 32 is already factually applied. This script does not execute or
  embed the migration; its only write is one guarded ledger INSERT.
*/

BEGIN;

LOCK TABLE supabase_migrations.schema_migrations
  IN SHARE ROW EXCLUSIVE MODE;

DO $ledger_repair$
DECLARE
  target_version constant text := '20260906120000';
  target_name constant text := 'transactional_workout_mutations';
  expected_before constant text[] := ARRAY[
    '20260526000000','20260526143855','20260526145349','20260526200005',
    '20260527214335','20260606124401','20260630120000','20260630123000',
    '20260701090000','20260704120000','20260705130000','20260705143000',
    '20260705160000','20260706120000','20260706121000','20260707190000',
    '20260710160000','20260713120000','20260716120000','20260716130000',
    '20260716131000','20260718120000','20260723120000','20260729120000',
    '20260809120000','20260809150000','20260809170000','20260812120000',
    '20260813120000','20260904120000','20260904130000'
  ]::text[];
  expected_after constant text[] := expected_before || target_version;
  expected_functions constant text[] := ARRAY[
    'public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)',
    'public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)',
    'public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])'
  ]::text[];
  ledger_oid oid := to_regclass('supabase_migrations.schema_migrations');
  actual_versions text[];
  function_signature text;
  function_oid oid;
  function_owner oid;
  ledger_count bigint;
  first_version text;
  last_version text;
  migration_31_count bigint;
  migration_32_count bigint;
  user_column_count bigint;
  version_column_count bigint;
  statements_column_count bigint;
  name_column_count bigint;
  version_attnum smallint;
  version_pk_count bigint;
BEGIN
  IF ledger_oid IS NULL THEN
    RAISE EXCEPTION
      'Migration 32 ledger repair aborted: schema_migrations is absent';
  END IF;

  SELECT
    count(*),
    count(*) FILTER (WHERE attribute.attname='version'
      AND attribute.atttypid='text'::regtype AND attribute.attnotnull),
    count(*) FILTER (WHERE attribute.attname='statements'
      AND attribute.atttypid='text[]'::regtype),
    count(*) FILTER (WHERE attribute.attname='name'
      AND attribute.atttypid='text'::regtype),
    min(attribute.attnum) FILTER (WHERE attribute.attname='version')
  INTO user_column_count,version_column_count,statements_column_count,
    name_column_count,version_attnum
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid=ledger_oid
    AND attribute.attnum>0
    AND NOT attribute.attisdropped;

  IF user_column_count<>3 OR version_column_count<>1
     OR statements_column_count<>1 OR name_column_count<>1 THEN
    RAISE EXCEPTION USING
      MESSAGE='Migration 32 ledger repair aborted: unexpected ledger structure',
      DETAIL=format(
        'columns=%s version=%s statements=%s name=%s',
        user_column_count,version_column_count,statements_column_count,
        name_column_count
      );
  END IF;

  SELECT count(*) INTO version_pk_count
  FROM pg_catalog.pg_constraint AS constraint_row
  WHERE constraint_row.conrelid=ledger_oid
    AND constraint_row.contype='p'
    AND constraint_row.conkey=ARRAY[version_attnum]::smallint[];

  IF version_pk_count<>1 THEN
    RAISE EXCEPTION
      'Migration 32 ledger repair aborted: version is not the sole primary key';
  END IF;

  SELECT
    coalesce(array_agg(version::text ORDER BY version::text),ARRAY[]::text[]),
    count(*) FILTER (WHERE version::text='20260904130000'),
    count(*) FILTER (WHERE version::text=target_version)
  INTO actual_versions,migration_31_count,migration_32_count
  FROM supabase_migrations.schema_migrations;

  IF actual_versions IS DISTINCT FROM expected_before
     OR migration_31_count<>1 OR migration_32_count<>0 THEN
    RAISE EXCEPTION USING
      MESSAGE='Migration 32 ledger repair aborted: ledger is not exactly migrations 1-31',
      DETAIL=format(
        'migration_31_count=%s migration_32_count=%s actual_versions=%s',
        migration_31_count,migration_32_count,actual_versions
      ),
      HINT='Do not modify the ledger until the discrepancy is investigated.';
  END IF;

  FOREACH function_signature IN ARRAY expected_functions LOOP
    function_oid := to_regprocedure(function_signature);
    SELECT procedure_row.proowner INTO function_owner
    FROM pg_catalog.pg_proc AS procedure_row
    WHERE procedure_row.oid=function_oid;

    IF function_oid IS NULL OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc AS procedure_row
      WHERE procedure_row.oid=function_oid
        AND procedure_row.prosecdef
        AND procedure_row.proconfig=ARRAY['search_path=pg_catalog']::text[]
        AND procedure_row.prorettype='uuid'::regtype::oid
        AND procedure_row.prolang=(SELECT oid FROM pg_catalog.pg_language
          WHERE lanname='plpgsql')
    ) THEN
      RAISE EXCEPTION
        'Migration 32 ledger repair aborted: factual function shape is invalid for %',
        function_signature;
    END IF;

    IF NOT pg_catalog.has_function_privilege(
         'authenticated',function_oid,'EXECUTE'
       )
       OR pg_catalog.has_function_privilege('anon',function_oid,'EXECUTE')
       OR EXISTS (
         SELECT 1 FROM pg_catalog.aclexplode(coalesce(
           (SELECT procedure_row.proacl FROM pg_catalog.pg_proc AS procedure_row
            WHERE procedure_row.oid=function_oid),
           pg_catalog.acldefault('f',function_owner)
         )) AS privilege_row
         WHERE privilege_row.grantee=0
           AND privilege_row.privilege_type='EXECUTE'
       ) THEN
      RAISE EXCEPTION
        'Migration 32 ledger repair aborted: factual function ACL is invalid for %',
        function_signature;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT expected_name
    FROM unnest(ARRAY[
      'save_workout_plan_atomic','reschedule_workout_atomic',
      'replace_remaining_workout_sets_atomic'
    ]::text[]) AS expected(expected_name)
    WHERE (SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
      JOIN pg_catalog.pg_namespace AS namespace
        ON namespace.oid=procedure_row.pronamespace
      WHERE namespace.nspname='public'
        AND procedure_row.proname=expected_name)<>1
  ) THEN
    RAISE EXCEPTION
      'Migration 32 ledger repair aborted: unexpected RPC overload or duplicate';
  END IF;

  INSERT INTO supabase_migrations.schema_migrations(version,statements,name)
  VALUES (target_version,ARRAY[]::text[],target_name);

  SELECT count(*),min(version::text),max(version::text),
    count(*) FILTER (WHERE version::text=target_version),
    array_agg(version::text ORDER BY version::text)
  INTO ledger_count,first_version,last_version,migration_32_count,actual_versions
  FROM supabase_migrations.schema_migrations;

  IF ledger_count<>32 OR first_version<>'20260526000000'
     OR last_version<>target_version OR migration_32_count<>1
     OR actual_versions IS DISTINCT FROM expected_after
     OR NOT EXISTS (
       SELECT 1 FROM supabase_migrations.schema_migrations
       WHERE version=target_version AND name=target_name
         AND statements=ARRAY[]::text[]
     ) THEN
    RAISE EXCEPTION USING
      MESSAGE='Migration 32 ledger repair aborted: postcondition failed',
      DETAIL=format(
        'count=%s first=%s last=%s migration_32_count=%s actual_versions=%s',
        ledger_count,first_version,last_version,migration_32_count,actual_versions
      );
  END IF;
END
$ledger_repair$;

COMMIT;

SELECT
  count(*)::bigint AS ledger_count,
  min(version::text) AS first_version,
  max(version::text) AS last_version,
  count(*) FILTER (WHERE version::text='20260906120000')::bigint
    AS migration_32_count,
  count(*)=32
    AND min(version::text)='20260526000000'
    AND max(version::text)='20260906120000'
    AND count(*) FILTER (
      WHERE version::text='20260906120000'
        AND name='transactional_workout_mutations'
        AND statements=ARRAY[]::text[]
    )=1 AS passed
FROM supabase_migrations.schema_migrations;
