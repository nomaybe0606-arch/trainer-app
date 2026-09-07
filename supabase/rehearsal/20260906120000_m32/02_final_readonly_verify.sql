/* Disposable-only, read-only final Migration 32 verification. */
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
  SELECT version::text AS version FROM supabase_migrations.schema_migrations
), ledger_issue AS (
  SELECT version FROM (
    SELECT version FROM remote_ledger EXCEPT SELECT version FROM expected_ledger
  ) AS unexpected
  UNION ALL
  SELECT version FROM (
    SELECT version FROM expected_ledger EXCEPT SELECT version FROM remote_ledger
  ) AS missing
), expected_function(signature) AS (
  VALUES
    ('public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)'::text),
    ('public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)'),
    ('public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])')
), function_issue AS (
  SELECT signature
  FROM expected_function
  LEFT JOIN pg_catalog.pg_proc AS procedure_row
    ON procedure_row.oid = to_regprocedure(signature)
  WHERE procedure_row.oid IS NULL
     OR NOT procedure_row.prosecdef
     OR procedure_row.proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']::text[]
     OR NOT pg_catalog.has_function_privilege('authenticated', procedure_row.oid, 'EXECUTE')
     OR pg_catalog.has_function_privilege('anon', procedure_row.oid, 'EXECUTE')
     OR EXISTS (
       SELECT 1 FROM pg_catalog.aclexplode(coalesce(
         procedure_row.proacl, pg_catalog.acldefault('f', procedure_row.proowner)
       )) AS privilege_row
       WHERE privilege_row.grantee = 0
         AND privilege_row.privilege_type = 'EXECUTE'
     )
), residue AS (
  SELECT
    (SELECT count(*) FROM auth.users WHERE email LIKE 'm32-%@coachflow.invalid')::bigint AS auth_count,
    (SELECT count(*) FROM public.clients WHERE first_name LIKE 'M32 %')::bigint AS client_count,
    (SELECT count(*) FROM public.exercise_library WHERE name LIKE 'M32 %')::bigint AS exercise_count,
    (SELECT count(*) FROM public.workouts WHERE name LIKE 'M32 %'
      OR name IN ('simple','simple moved','merge source','empty target','merged',
                  'pop one','pop two','replace','concurrent replace','reverse A',
                  'reverse B','save merge source','save merge target',
                  'save raced','merge raced'))::bigint AS workout_count,
    (SELECT count(*) FROM pg_catalog.pg_trigger WHERE tgname LIKE 'm32_fail_%')::bigint AS trigger_count
), checkpoint AS (
  SELECT 1 AS ordinal, '01_disposable_ledger_baseline_exact_1_to_28'::text AS checkpoint,
    ((SELECT count(*) FROM ledger_issue)
      + CASE WHEN (SELECT count(*) FROM remote_ledger)=28 THEN 0 ELSE 1 END
      + CASE WHEN (SELECT count(*) FROM remote_ledger WHERE version IN
          ('20260813120000','20260904120000','20260904130000','20260906120000'))=0
        THEN 0 ELSE 1 END)::bigint AS invalid_count,
    NOT EXISTS (SELECT 1 FROM ledger_issue)
      AND (SELECT count(*) FROM remote_ledger)=28
      AND (SELECT count(*) FROM remote_ledger WHERE version IN
        ('20260813120000','20260904120000','20260904130000','20260906120000'))=0 AS passed,
    jsonb_build_object('ledger_count',(SELECT count(*) FROM remote_ledger),
      'first_version',(SELECT min(version) FROM remote_ledger),
      'last_version',(SELECT max(version) FROM remote_ledger),
      'migration_29_count',(SELECT count(*) FROM remote_ledger WHERE version='20260813120000'),
      'migration_30_count',(SELECT count(*) FROM remote_ledger WHERE version='20260904120000'),
      'migration_31_count',(SELECT count(*) FROM remote_ledger WHERE version='20260904130000'),
      'migration_32_count',(SELECT count(*) FROM remote_ledger WHERE version='20260906120000'),
      'qualification_versions_intentionally_ledger_absent',true) AS details
  UNION ALL
  SELECT 2,'02_rpc_security_and_acl',(SELECT count(*) FROM function_issue),
    NOT EXISTS(SELECT 1 FROM function_issue),
    jsonb_build_object('issues',coalesce((SELECT jsonb_agg(signature ORDER BY signature) FROM function_issue),'[]'::jsonb))
  UNION ALL
  SELECT 3,'03_no_hosted_fixture_residue',
    residue.auth_count+residue.client_count+residue.exercise_count+residue.workout_count,
    residue.auth_count+residue.client_count+residue.exercise_count+residue.workout_count=0,
    to_jsonb(residue)-'trigger_count' FROM residue
  UNION ALL
  SELECT 4,'04_no_test_trigger_residue',residue.trigger_count,residue.trigger_count=0,
    jsonb_build_object('test_trigger_count',residue.trigger_count) FROM residue
  UNION ALL
  SELECT 5,'05_scope_attestation',0,true,
    jsonb_build_object('candidate','supabase/migrations/20260906120000_transactional_workout_mutations.sql',
      'production_touched',false,'production_ref_forbidden','hcmkxgdavtxeeekvucis',
      'disposable_ref','wawvjwniavdmnzyozlbj')
)
SELECT checkpoint,invalid_count,passed,details,bool_and(passed) OVER() AS qualification_go
FROM checkpoint ORDER BY ordinal;
