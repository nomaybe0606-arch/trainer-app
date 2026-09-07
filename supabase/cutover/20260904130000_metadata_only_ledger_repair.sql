/*
  CoachFlow production migration-31 ledger repair after verified manual apply.

  Migration 20260904130000 has already been executed and independently
  verified. This script does not execute that migration. Its only write is one
  guarded INSERT into supabase_migrations.schema_migrations.

  Supabase CLI 2.114.0 ledger shape:
    version    text NOT NULL PRIMARY KEY
    statements text[]
    name       text

  The empty statements array is intentional: no migration statement is
  executed or embedded by this metadata-only SQL Editor repair.

  Any failed assertion raises an exception. Because all work is inside this
  explicit transaction, the INSERT is rolled back and COMMIT cannot persist it.
*/

BEGIN;

-- Serialize this guarded check-and-insert against concurrent ledger writers.
LOCK TABLE supabase_migrations.schema_migrations
  IN SHARE ROW EXCLUSIVE MODE;

DO $ledger_repair$
DECLARE
  target_version constant text := '20260904130000';
  target_name constant text := 'harden_similar_exercise_integrity';
  expected_before constant text[] := ARRAY[
    '20260526000000',
    '20260526143855',
    '20260526145349',
    '20260526200005',
    '20260527214335',
    '20260606124401',
    '20260630120000',
    '20260630123000',
    '20260701090000',
    '20260704120000',
    '20260705130000',
    '20260705143000',
    '20260705160000',
    '20260706120000',
    '20260706121000',
    '20260707190000',
    '20260710160000',
    '20260713120000',
    '20260716120000',
    '20260716130000',
    '20260716131000',
    '20260718120000',
    '20260723120000',
    '20260729120000',
    '20260809120000',
    '20260809150000',
    '20260809170000',
    '20260812120000',
    '20260813120000',
    '20260904120000'
  ]::text[];
  expected_after constant text[] := expected_before || target_version;
  ledger_oid oid := to_regclass('supabase_migrations.schema_migrations');
  actual_versions text[];
  ledger_count bigint;
  first_version text;
  last_version text;
  target_count bigint;
  migration_30_count_before bigint;
  migration_31_count_before bigint;
  user_column_count bigint;
  version_column_count bigint;
  statements_column_count bigint;
  name_column_count bigint;
  version_attnum smallint;
  version_pk_count bigint;
BEGIN
  IF ledger_oid IS NULL THEN
    RAISE EXCEPTION
      'Ledger repair aborted: supabase_migrations.schema_migrations is absent';
  END IF;

  /* Refuse to write unless the live ledger has the exact CLI 2.114.0 shape. */
  SELECT
    count(*),
    count(*) FILTER (
      WHERE attribute.attname = 'version'
        AND attribute.atttypid = 'text'::regtype
        AND attribute.attnotnull
    ),
    count(*) FILTER (
      WHERE attribute.attname = 'statements'
        AND attribute.atttypid = 'text[]'::regtype
    ),
    count(*) FILTER (
      WHERE attribute.attname = 'name'
        AND attribute.atttypid = 'text'::regtype
    ),
    min(attribute.attnum) FILTER (WHERE attribute.attname = 'version')
  INTO
    user_column_count,
    version_column_count,
    statements_column_count,
    name_column_count,
    version_attnum
  FROM pg_catalog.pg_attribute AS attribute
  WHERE attribute.attrelid = ledger_oid
    AND attribute.attnum > 0
    AND NOT attribute.attisdropped;

  IF user_column_count <> 3
     OR version_column_count <> 1
     OR statements_column_count <> 1
     OR name_column_count <> 1 THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Ledger repair aborted: unexpected schema_migrations structure',
      DETAIL = format(
        'columns=%s version_matches=%s statements_matches=%s name_matches=%s',
        user_column_count,
        version_column_count,
        statements_column_count,
        name_column_count
      );
  END IF;

  SELECT count(*)
  INTO version_pk_count
  FROM pg_catalog.pg_constraint AS constraint_row
  WHERE constraint_row.conrelid = ledger_oid
    AND constraint_row.contype = 'p'
    AND constraint_row.conkey = ARRAY[version_attnum]::smallint[];

  IF version_pk_count <> 1 THEN
    RAISE EXCEPTION
      'Ledger repair aborted: version is not the sole primary-key column';
  END IF;

  /* Exact precondition: all and only migrations 1-30, with 31 absent. */
  SELECT
    coalesce(
      array_agg(migration.version::text ORDER BY migration.version::text),
      ARRAY[]::text[]
    ),
    count(*) FILTER (
      WHERE migration.version::text = '20260904120000'
    ),
    count(*) FILTER (
      WHERE migration.version::text = target_version
    )
  INTO
    actual_versions,
    migration_30_count_before,
    migration_31_count_before
  FROM supabase_migrations.schema_migrations AS migration;

  IF actual_versions IS DISTINCT FROM expected_before
     OR migration_30_count_before <> 1
     OR migration_31_count_before <> 0 THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Migration-31 ledger repair aborted: pre-repair ledger is not exactly migrations 1-30',
      DETAIL = format(
        'migration_30_count=%s migration_31_count=%s actual_versions=%s',
        migration_30_count_before,
        migration_31_count_before,
        actual_versions
      ),
      HINT = 'Do not modify the ledger until the discrepancy is investigated.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM supabase_migrations.schema_migrations
    WHERE version = target_version
  ) THEN
    RAISE EXCEPTION
      'Ledger repair aborted: migration % is already present', target_version;
  END IF;

  INSERT INTO supabase_migrations.schema_migrations (
    version,
    statements,
    name
  )
  VALUES (
    target_version,
    ARRAY[]::text[],
    target_name
  );

  /* Exact postcondition: all and only migrations 1-31. */
  SELECT
    count(*),
    min(migration.version::text),
    max(migration.version::text),
    count(*) FILTER (WHERE migration.version::text = target_version),
    coalesce(
      array_agg(migration.version::text ORDER BY migration.version::text),
      ARRAY[]::text[]
    )
  INTO
    ledger_count,
    first_version,
    last_version,
    target_count,
    actual_versions
  FROM supabase_migrations.schema_migrations AS migration;

  IF ledger_count <> 31
     OR first_version <> '20260526000000'
     OR last_version <> target_version
     OR target_count <> 1
     OR actual_versions IS DISTINCT FROM expected_after THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Ledger repair aborted: post-repair verification failed',
      DETAIL = format(
        'count=%s first=%s last=%s target_count=%s actual_versions=%s',
        ledger_count,
        first_version,
        last_version,
        target_count,
        actual_versions
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM supabase_migrations.schema_migrations
    WHERE version = target_version
      AND name = target_name
      AND statements = ARRAY[]::text[]
  ) THEN
    RAISE EXCEPTION
      'Ledger repair aborted: migration % metadata differs from the intended row',
      target_version;
  END IF;
END
$ledger_repair$;

COMMIT;

/* Read-only result shown by SQL Editor after a successful COMMIT. */
SELECT
  count(*)::bigint AS ledger_count,
  min(version::text) AS first_version,
  max(version::text) AS last_version,
  count(*) FILTER (WHERE version::text = '20260904130000')::bigint
    AS migration_31_count,
  (
    count(*) = 31
    AND min(version::text) = '20260526000000'
    AND max(version::text) = '20260904130000'
    AND count(*) FILTER (
      WHERE version::text = '20260904130000'
        AND name = 'harden_similar_exercise_integrity'
        AND statements = ARRAY[]::text[]
    ) = 1
  ) AS passed
FROM supabase_migrations.schema_migrations;
