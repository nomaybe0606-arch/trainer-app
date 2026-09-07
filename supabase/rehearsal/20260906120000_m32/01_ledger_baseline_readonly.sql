/*
  Disposable-only, read-only ledger verification for Migration 32.

  This disposable preserves its established exact 1-28 ledger baseline.
  Migrations 29-32 are factually applied for qualification and intentionally
  remain ledger-absent. This statement performs no writes.
*/
WITH expected_ledger(version) AS (
  VALUES
    ('20260526000000'::text),('20260526143855'),('20260526145349'),
    ('20260526200005'),('20260527214335'),('20260606124401'),
    ('20260630120000'),('20260630123000'),('20260701090000'),
    ('20260704120000'),('20260705130000'),('20260705143000'),
    ('20260705160000'),('20260706120000'),('20260706121000'),
    ('20260707190000'),('20260710160000'),('20260713120000'),
    ('20260716120000'),('20260716130000'),('20260716131000'),
    ('20260718120000'),('20260723120000'),('20260729120000'),
    ('20260809120000'),('20260809150000'),('20260809170000'),
    ('20260812120000')
), remote_ledger AS (
  SELECT version::text AS version
  FROM supabase_migrations.schema_migrations
), ledger_duplicate AS (
  SELECT version, count(*)::bigint AS occurrence_count
  FROM remote_ledger
  GROUP BY version
  HAVING count(*) <> 1
), ledger_difference AS (
  SELECT 'unexpected'::text AS difference, version
  FROM (
    SELECT version FROM remote_ledger
    EXCEPT
    SELECT version FROM expected_ledger
  ) AS unexpected

  UNION ALL

  SELECT 'missing', version
  FROM (
    SELECT version FROM expected_ledger
    EXCEPT
    SELECT version FROM remote_ledger
  ) AS missing
), ledger_state AS (
  SELECT
    count(*)::bigint AS ledger_count,
    min(version) AS first_version,
    max(version) AS last_version,
    count(*) FILTER (WHERE version IN (
      '20260813120000','20260904120000','20260904130000','20260906120000'
    ))::bigint AS qualification_only_version_count,
    pg_catalog.md5(coalesce(string_agg(version, '' ORDER BY version), ''))
      AS fingerprint
  FROM remote_ledger
)
SELECT
  '01_disposable_ledger_baseline_exactly_1_to_28'::text AS checkpoint,
  ((SELECT count(*) FROM ledger_duplicate)
    + (SELECT count(*) FROM ledger_difference)
    + CASE WHEN ledger.ledger_count = 28
        AND ledger.first_version = '20260526000000'
        AND ledger.last_version = '20260812120000'
        AND ledger.qualification_only_version_count = 0
      THEN 0 ELSE 1 END)::bigint AS invalid_count,
  ledger.ledger_count = 28
    AND ledger.first_version = '20260526000000'
    AND ledger.last_version = '20260812120000'
    AND ledger.qualification_only_version_count = 0
    AND NOT EXISTS (SELECT 1 FROM ledger_duplicate)
    AND NOT EXISTS (SELECT 1 FROM ledger_difference) AS passed,
  jsonb_build_object(
    'ledger_count', ledger.ledger_count,
    'first_version', ledger.first_version,
    'last_version', ledger.last_version,
    'migration_29_count', (SELECT count(*) FROM remote_ledger
      WHERE version = '20260813120000'),
    'migration_30_count', (SELECT count(*) FROM remote_ledger
      WHERE version = '20260904120000'),
    'migration_31_count', (SELECT count(*) FROM remote_ledger
      WHERE version = '20260904130000'),
    'migration_32_count', (SELECT count(*) FROM remote_ledger
      WHERE version = '20260906120000'),
    'duplicate_count', (SELECT count(*) FROM ledger_duplicate),
    'difference_count', (SELECT count(*) FROM ledger_difference),
    'ledger_fingerprint', ledger.fingerprint,
    'ledger_write_performed', false
  ) AS details,
  ledger.ledger_count = 28
    AND ledger.first_version = '20260526000000'
    AND ledger.last_version = '20260812120000'
    AND ledger.qualification_only_version_count = 0
    AND NOT EXISTS (SELECT 1 FROM ledger_duplicate)
    AND NOT EXISTS (SELECT 1 FROM ledger_difference) AS baseline_go
FROM ledger_state AS ledger;
