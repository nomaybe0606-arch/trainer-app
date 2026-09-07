/* Migration 32 production final verifier after a separately authorized ledger record. Read-only. */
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
    ('20260812120000'),('20260813120000'),('20260904120000'),
    ('20260904130000'),('20260906120000')
), remote_ledger AS (
  SELECT version::text AS version FROM supabase_migrations.schema_migrations
), ledger_issue AS (
  SELECT version FROM (SELECT version FROM remote_ledger EXCEPT SELECT version FROM expected_ledger) unexpected
  UNION ALL
  SELECT version FROM (SELECT version FROM expected_ledger EXCEPT SELECT version FROM remote_ledger) missing
), ledger_state AS (
  SELECT count(*)::bigint AS ledger_count,min(version) AS first_version,max(version) AS last_version,
    count(*) FILTER(WHERE version='20260906120000')::bigint AS migration_32_count
  FROM remote_ledger
), ledger_row AS (
  SELECT count(*)::bigint AS version_count,
    count(*) FILTER(WHERE name='transactional_workout_mutations'
      AND statements=ARRAY[]::text[])::bigint AS exact_metadata_count
  FROM supabase_migrations.schema_migrations WHERE version::text='20260906120000'
), expected_function(signature,function_name) AS (
  VALUES
    ('public.save_workout_plan_atomic(uuid,uuid,uuid,text,date,time without time zone,jsonb,timestamp with time zone)'::text,'save_workout_plan_atomic'::text),
    ('public.reschedule_workout_atomic(uuid,date,time without time zone,boolean,text)','reschedule_workout_atomic'),
    ('public.replace_remaining_workout_sets_atomic(uuid,uuid,uuid[])','replace_remaining_workout_sets_atomic')
), actual_function AS (
  SELECT expected.signature,expected.function_name,procedure_row.oid,procedure_row.proowner,
    procedure_row.prosecdef,procedure_row.proconfig,procedure_row.prorettype,
    procedure_row.prolang,owner_role.rolname AS owner_name,
    owner_role.rolsuper OR owner_role.rolbypassrls AS owner_bypasses_rls,
    pg_catalog.pg_get_functiondef(procedure_row.oid) AS definition
  FROM expected_function AS expected
  LEFT JOIN pg_catalog.pg_proc AS procedure_row ON procedure_row.oid=to_regprocedure(expected.signature)
  LEFT JOIN pg_catalog.pg_roles AS owner_role ON owner_role.oid=procedure_row.proowner
), function_issue(issue) AS (
  SELECT signature FROM actual_function
  WHERE oid IS NULL OR NOT prosecdef
    OR proconfig IS DISTINCT FROM ARRAY['search_path=pg_catalog']::text[]
    OR prorettype IS DISTINCT FROM 'uuid'::regtype::oid
    OR prolang IS DISTINCT FROM (SELECT oid FROM pg_catalog.pg_language WHERE lanname='plpgsql')
    OR NOT coalesce(owner_bypasses_rls,false)
    OR NOT pg_catalog.has_function_privilege('authenticated',oid,'EXECUTE')
    OR pg_catalog.has_function_privilege('anon',oid,'EXECUTE')
    OR EXISTS(SELECT 1 FROM pg_catalog.aclexplode(coalesce(
      (SELECT proc.proacl FROM pg_catalog.pg_proc AS proc WHERE proc.oid=actual_function.oid),
      pg_catalog.acldefault('f',actual_function.proowner))) privilege_row
      WHERE privilege_row.privilege_type='EXECUTE'
        AND privilege_row.grantee NOT IN(actual_function.proowner,
          coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname='authenticated'),0),
          coalesce((SELECT oid FROM pg_catalog.pg_roles WHERE rolname='service_role'),0)))
  UNION ALL
  SELECT 'unexpected overload: '||expected.function_name FROM expected_function AS expected
  WHERE (SELECT count(*) FROM pg_catalog.pg_proc AS procedure_row
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid=procedure_row.pronamespace
    WHERE namespace.nspname='public' AND procedure_row.proname=expected.function_name)<>1
  UNION ALL
  SELECT 'save definition mismatch' WHERE NOT coalesce((SELECT definition ILIKE
    '%jsonb_array_elements(p_entries)%' AND definition ILIKE '%Workout changed since it was loaded%'
    FROM actual_function WHERE function_name='save_workout_plan_atomic'),false)
  UNION ALL
  SELECT 'reschedule definition mismatch' WHERE NOT coalesce((SELECT definition ILIKE
    '%pg_advisory_xact_lock%' AND definition ILIKE '%A populated workout already occupies this schedule slot%'
    FROM actual_function WHERE function_name='reschedule_workout_atomic'),false)
  UNION ALL
  SELECT 'replace definition mismatch' WHERE NOT coalesce((SELECT definition ILIKE
    '%UPDATE public.workout_exercise_sets%' AND definition ILIKE
    '%SET updated_at = pg_catalog.clock_timestamp()%'
    FROM actual_function WHERE function_name='replace_remaining_workout_sets_atomic'),false)
), required_column(table_name,column_name,type_oid,not_null) AS (
  VALUES
    ('clients'::text,'id'::text,'uuid'::regtype::oid,true),('clients','trainer_id','uuid'::regtype::oid,true),
    ('exercise_library','id','uuid'::regtype::oid,true),('exercise_library','trainer_id','uuid'::regtype::oid,false),
    ('exercise_library','is_custom','boolean'::regtype::oid,true),
    ('workout_templates','id','uuid'::regtype::oid,true),('workout_templates','trainer_id','uuid'::regtype::oid,false),
    ('workout_templates','category','text'::regtype::oid,true),('workout_templates','is_global','boolean'::regtype::oid,true),
    ('workouts','id','uuid'::regtype::oid,true),('workouts','client_id','uuid'::regtype::oid,true),
    ('workouts','trainer_id','uuid'::regtype::oid,true),('workouts','template_id','uuid'::regtype::oid,false),
    ('workouts','scheduled_date','date'::regtype::oid,false),('workouts','scheduled_time','time'::regtype::oid,false),
    ('workouts','status','text'::regtype::oid,true),('workouts','updated_at','timestamptz'::regtype::oid,true),
    ('workout_exercises','id','uuid'::regtype::oid,true),('workout_exercises','workout_id','uuid'::regtype::oid,true),
    ('workout_exercises','exercise_id','uuid'::regtype::oid,true),('workout_exercises','order_index','integer'::regtype::oid,true),
    ('workout_exercises','prescribed_sets','integer'::regtype::oid,true),('workout_exercises','prescribed_reps','integer'::regtype::oid,true),
    ('workout_exercises','prescribed_rpe','numeric'::regtype::oid,false),('workout_exercises','rest_seconds','integer'::regtype::oid,true),
    ('workout_exercises','notes','text'::regtype::oid,true),('workout_exercises','is_substitution','boolean'::regtype::oid,true),
    ('workout_exercises','original_exercise_id','uuid'::regtype::oid,false),
    ('workout_exercise_sets','id','uuid'::regtype::oid,true),('workout_exercise_sets','workout_exercise_id','uuid'::regtype::oid,true),
    ('workout_exercise_sets','set_number','integer'::regtype::oid,true),('workout_exercise_sets','weight','numeric'::regtype::oid,true),
    ('workout_exercise_sets','reps','integer'::regtype::oid,true),('workout_exercise_sets','rpe','numeric'::regtype::oid,false),
    ('workout_exercise_sets','completed','boolean'::regtype::oid,true)
), expected_fk(source_table,source_column,target_table,delete_action) AS (
  VALUES ('workouts'::text,'client_id'::text,'clients'::text,'c'::"char"),
    ('workouts','template_id','workout_templates','n'::"char"),
    ('workout_exercises','workout_id','workouts','c'::"char"),
    ('workout_exercises','exercise_id','exercise_library','r'::"char"),
    ('workout_exercises','original_exercise_id','exercise_library','n'::"char"),
    ('workout_exercise_sets','workout_exercise_id','workout_exercises','c'::"char")
), schema_state AS (
  SELECT
    (SELECT count(*) FROM required_column AS required WHERE EXISTS(SELECT 1
      FROM pg_catalog.pg_attribute AS attribute
      WHERE attribute.attrelid=to_regclass('public.'||required.table_name)
        AND attribute.attname=required.column_name AND attribute.atttypid=required.type_oid
        AND attribute.attnotnull=required.not_null AND attribute.attnum>0
        AND NOT attribute.attisdropped))::bigint AS matching_column_count,
    (SELECT count(*) FROM required_column)::bigint AS expected_column_count,
    (SELECT count(*) FROM pg_catalog.pg_class AS relation WHERE relation.oid IN
      (to_regclass('public.clients'),to_regclass('public.exercise_library'),
       to_regclass('public.workout_templates'),to_regclass('public.workouts'),
       to_regclass('public.workout_exercises'),to_regclass('public.workout_exercise_sets'))
      AND relation.relrowsecurity AND NOT relation.relforcerowsecurity)::bigint AS valid_rls_count,
    (SELECT count(*) FROM expected_fk AS expected WHERE (SELECT count(*)
      FROM pg_catalog.pg_constraint AS constraint_row
      JOIN pg_catalog.pg_attribute AS source_attribute ON source_attribute.attrelid=constraint_row.conrelid
        AND constraint_row.conkey=ARRAY[source_attribute.attnum]::smallint[]
      JOIN pg_catalog.pg_attribute AS target_attribute ON target_attribute.attrelid=constraint_row.confrelid
        AND constraint_row.confkey=ARRAY[target_attribute.attnum]::smallint[]
      WHERE constraint_row.conrelid=to_regclass('public.'||expected.source_table)
        AND source_attribute.attname=expected.source_column
        AND constraint_row.confrelid=to_regclass('public.'||expected.target_table)
        AND target_attribute.attname='id' AND constraint_row.contype='f'
        AND constraint_row.convalidated AND NOT constraint_row.condeferrable
        AND NOT constraint_row.condeferred AND constraint_row.confdeltype=expected.delete_action
        AND constraint_row.confupdtype='a')=1)::bigint AS valid_fk_count,
    (SELECT count(*) FROM pg_catalog.pg_indexes WHERE schemaname='public'
      AND tablename='workout_exercises' AND indexname='workout_exercises_workout_order_idx'
      AND indexdef ILIKE 'CREATE UNIQUE INDEX%' AND indexdef ILIKE
        '%(workout_id, order_index)%')::bigint AS valid_order_index_count
), data_state AS (
  SELECT
    (SELECT count(*) FROM public.workouts AS workout LEFT JOIN public.clients AS client
      ON client.id=workout.client_id WHERE client.id IS NULL
        OR client.trainer_id IS DISTINCT FROM workout.trainer_id)::bigint AS invalid_client_count,
    (SELECT count(*) FROM public.workouts AS workout WHERE workout.template_id IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM public.workout_templates AS template
        WHERE template.id=workout.template_id AND ((template.trainer_id=workout.trainer_id
          AND NOT template.is_global AND pg_catalog.lower(pg_catalog.btrim(template.category))<>'global')
          OR (template.trainer_id IS NULL AND template.is_global))))::bigint AS invalid_template_count,
    (SELECT count(*) FROM public.workout_exercises AS workout_exercise WHERE NOT EXISTS(
      SELECT 1 FROM public.workouts AS workout JOIN public.exercise_library AS exercise
        ON exercise.id=workout_exercise.exercise_id WHERE workout.id=workout_exercise.workout_id
        AND ((exercise.trainer_id=workout.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom))))::bigint AS invalid_exercise_count,
    (SELECT count(*) FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.original_exercise_id IS NOT NULL AND NOT EXISTS(
        SELECT 1 FROM public.workouts AS workout JOIN public.exercise_library AS exercise
          ON exercise.id=workout_exercise.original_exercise_id WHERE workout.id=workout_exercise.workout_id
          AND ((exercise.trainer_id=workout.trainer_id AND exercise.is_custom)
            OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom))))::bigint AS invalid_original_count,
    (SELECT count(*) FROM public.workout_exercises WHERE order_index<0)::bigint
      AS negative_order_count,
    (SELECT count(*) FROM public.workout_exercises
      WHERE order_index BETWEEN -1000000 AND -1)::bigint
      AS legacy_negative_order_count,
    (SELECT count(*) FROM public.workout_exercises
      WHERE order_index<=-1000001)::bigint AS m32_sentinel_order_count,
    (SELECT count(*) FROM public.workout_exercise_sets WHERE set_number<1)::bigint AS invalid_set_number_count,
    (SELECT count(*) FROM (SELECT workout_exercise_id,set_number FROM public.workout_exercise_sets
      GROUP BY workout_exercise_id,set_number HAVING count(*)>1) duplicate)::bigint AS duplicate_set_group_count,
    (SELECT count(*) FROM (SELECT trainer_id,client_id,scheduled_date,scheduled_time
      FROM public.workouts WHERE scheduled_date IS NOT NULL AND scheduled_time IS NOT NULL
        AND status<>'completed' GROUP BY trainer_id,client_id,scheduled_date,scheduled_time
      HAVING count(*)>1) collision)::bigint AS active_schedule_collision_group_count
), policy_state AS (
  SELECT
    count(*) FILTER (WHERE tablename='exercise_library')::bigint AS exercise_count,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
      policyname,permissive,to_jsonb(roles),cmd,qual,with_check)::text),''
      ORDER BY policyname,cmd) FILTER(WHERE tablename='exercise_library'),'')) AS exercise_fingerprint,
    count(*) FILTER (WHERE tablename='workout_template_exercises')::bigint AS wte_count,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
      policyname,permissive,to_jsonb(roles),cmd,qual,with_check)::text),''
      ORDER BY policyname,cmd) FILTER(WHERE tablename='workout_template_exercises'),'')) AS wte_fingerprint,
    count(*) FILTER (WHERE tablename IN ('workouts','workout_exercises','trainer_hidden_exercises'))::bigint
      AS migration_30_count,
    pg_catalog.md5(coalesce(string_agg(pg_catalog.md5(jsonb_build_array(
      tablename,policyname,permissive,to_jsonb(roles),cmd,qual,with_check)::text),''
      ORDER BY tablename,policyname) FILTER(WHERE tablename IN
        ('workouts','workout_exercises','trainer_hidden_exercises')),'')) AS migration_30_fingerprint
  FROM pg_catalog.pg_policies
  WHERE schemaname='public' AND tablename IN ('exercise_library',
    'workout_template_exercises','workouts','workout_exercises','trainer_hidden_exercises')
), regression_state AS (
  SELECT
    (SELECT count(*) FROM public.exercise_library AS exercise
      WHERE NOT((exercise.trainer_id IS NULL AND NOT exercise.is_custom)
        OR (exercise.trainer_id IS NOT NULL AND exercise.is_custom)))::bigint AS migration_29_row_issues,
    (SELECT count(*) FROM public.workout_templates AS template
      WHERE NOT ((template.trainer_id IS NULL AND template.is_global)
        OR (template.trainer_id IS NOT NULL AND NOT template.is_global
          AND pg_catalog.lower(pg_catalog.btrim(template.category))<>'global')))::bigint
      AS migration_29_template_issues,
    (SELECT count(*) FROM public.workout_template_exercises AS template_exercise
      LEFT JOIN public.workout_templates AS template ON template.id=template_exercise.template_id
      LEFT JOIN public.exercise_library AS exercise ON exercise.id=template_exercise.exercise_id
      WHERE NOT ((template.trainer_id IS NULL AND template.is_global
          AND exercise.trainer_id IS NULL AND NOT exercise.is_custom)
        OR (template.trainer_id IS NOT NULL AND NOT template.is_global
          AND pg_catalog.lower(pg_catalog.btrim(template.category))<>'global'
          AND ((exercise.trainer_id=template.trainer_id AND exercise.is_custom)
            OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)))))::bigint
      AS migration_29_wte_issues,
    policy.exercise_count=4
      AND policy.exercise_fingerprint='ba1c89f91824395a74e270bc98c324b5'
      AND policy.wte_count=4
      AND policy.wte_fingerprint='2de29b956c96d994fdd93e8a06806033'
      AS migration_29_policy_valid,
    policy.migration_30_count=12
      AND policy.migration_30_fingerprint='ea0184ded73e8ffc416946ef82e27d28'
      AS migration_30_policy_valid,
    (SELECT count(*) FROM public.exercise_library AS source LEFT JOIN public.exercise_library AS target
      ON target.id=source.similar_exercise_id WHERE NOT(source.similar_exercise_id IS NULL OR (
        source.trainer_id IS NOT NULL AND source.is_custom
        AND source.similar_exercise_id IS DISTINCT FROM source.id AND target.id IS NOT NULL
        AND target.trainer_id IS NULL AND NOT target.is_custom)))::bigint AS migration_31_similarity_issues,
    (SELECT count(*) FROM pg_catalog.pg_trigger WHERE tgrelid=to_regclass('public.exercise_library')
      AND NOT tgisinternal AND tgname='validate_exercise_similarity_target'
      AND tgenabled IN('O','A') AND tgfoid=to_regprocedure(
        'public.validate_exercise_similarity_target()'))::bigint AS migration_31_trigger_count
  FROM policy_state AS policy
), residue_state AS (
  SELECT
    (SELECT count(*) FROM auth.users
      WHERE id::text LIKE 'c1320000-%'
        OR email LIKE 'm32-%@coachflow.invalid'
        OR email LIKE 'm32-%@coachflow.test')::bigint AS auth_fixture_count,
    (SELECT count(*) FROM public.clients
      WHERE id::text LIKE 'c1320000-%')::bigint AS client_fixture_count,
    (SELECT count(*) FROM public.exercise_library
      WHERE id::text LIKE 'c1320000-%')::bigint AS exercise_fixture_count,
    (SELECT count(*) FROM public.workouts
      WHERE id::text LIKE 'c1320000-%')::bigint AS workout_fixture_count,
    (SELECT count(*) FROM pg_catalog.pg_trigger
      WHERE tgname LIKE 'm32_fail_%')::bigint AS test_trigger_count
), gate AS (
  SELECT ledger.ledger_count=32 AND ledger.first_version='20260526000000'
      AND ledger.last_version='20260906120000' AND ledger.migration_32_count=1
      AND NOT EXISTS(SELECT 1 FROM ledger_issue)
      AND ledger_row.version_count=1 AND ledger_row.exact_metadata_count=1 AS ledger_valid,
    NOT EXISTS(SELECT 1 FROM function_issue) AS function_valid,
    schema.matching_column_count=schema.expected_column_count AND schema.valid_rls_count=6
      AND schema.valid_fk_count=6 AND schema.valid_order_index_count=1 AS schema_valid,
    data.invalid_client_count+data.invalid_template_count+data.invalid_exercise_count
      +data.invalid_original_count+data.m32_sentinel_order_count+data.invalid_set_number_count
      +data.duplicate_set_group_count+data.active_schedule_collision_group_count=0 AS data_valid,
    regression.migration_29_row_issues=0 AND regression.migration_29_template_issues=0
      AND regression.migration_29_wte_issues=0 AND regression.migration_29_policy_valid
      AND regression.migration_30_policy_valid
      AND regression.migration_31_similarity_issues=0
      AND regression.migration_31_trigger_count=1 AS regression_valid,
    residue.auth_fixture_count+residue.client_fixture_count
      +residue.exercise_fixture_count+residue.workout_fixture_count
      +residue.test_trigger_count=0 AS residue_valid
  FROM ledger_state AS ledger CROSS JOIN ledger_row
  CROSS JOIN schema_state AS schema CROSS JOIN data_state AS data
  CROSS JOIN regression_state AS regression CROSS JOIN residue_state AS residue
), checkpoint AS (
  SELECT 1 AS ordinal,'01_ledger_exact_1_to_32_and_m32_once'::text AS checkpoint,
    ((SELECT count(*) FROM ledger_issue)+abs(ledger.ledger_count-32)
      +abs(ledger.migration_32_count-1)+abs(ledger_row.exact_metadata_count-1))::bigint AS invalid_count,
    gate.ledger_valid AS passed,jsonb_build_object('ledger_count',ledger.ledger_count,
      'first_version',ledger.first_version,'last_version',ledger.last_version,
      'migration_32_count',ledger.migration_32_count,'exact_metadata_count',ledger_row.exact_metadata_count)
      AS details FROM ledger_state AS ledger CROSS JOIN ledger_row CROSS JOIN gate
  UNION ALL
  SELECT 2,'02_m32_functions_security_acl_and_definition',(SELECT count(*) FROM function_issue),
    gate.function_valid,jsonb_build_object('issues',coalesce((SELECT jsonb_agg(function_issue.issue
      ORDER BY function_issue.issue) FROM function_issue),'[]'::jsonb)) FROM gate
  UNION ALL
  SELECT 3,'03_schema_fk_index_rls_still_valid',
    ((schema.expected_column_count-schema.matching_column_count)+(6-schema.valid_rls_count)
      +(6-schema.valid_fk_count)+(1-schema.valid_order_index_count))::bigint,
    gate.schema_valid,to_jsonb(schema) FROM schema_state AS schema CROSS JOIN gate
  UNION ALL
  SELECT 4,'04_workout_data_invariants_still_valid',data.invalid_client_count
      +data.invalid_template_count+data.invalid_exercise_count+data.invalid_original_count
      +data.m32_sentinel_order_count+data.invalid_set_number_count+data.duplicate_set_group_count
      +data.active_schedule_collision_group_count,gate.data_valid,
    to_jsonb(data)||jsonb_build_object(
      'legacy_negative_order_classification','WARN / NON-BLOCKING',
      'legacy_cleanup_deferred',true)
    FROM data_state AS data CROSS JOIN gate
  UNION ALL
  SELECT 5,'05_migrations_29_to_31_regression',regression.migration_29_row_issues
      +regression.migration_29_template_issues+regression.migration_29_wte_issues
      +(NOT regression.migration_29_policy_valid)::integer
      +(NOT regression.migration_30_policy_valid)::integer+regression.migration_31_similarity_issues
      +abs(regression.migration_31_trigger_count-1),gate.regression_valid,to_jsonb(regression)
    FROM regression_state AS regression CROSS JOIN gate
  UNION ALL
  SELECT 6,'06_frozen_m32_final_compatibility',
    ((NOT gate.ledger_valid)::integer+(NOT gate.function_valid)::integer
      +(NOT gate.schema_valid)::integer+(NOT gate.data_valid)::integer
      +(NOT gate.regression_valid)::integer+(NOT gate.residue_valid)::integer)::bigint,
    gate.ledger_valid AND gate.function_valid AND gate.schema_valid
      AND gate.data_valid AND gate.regression_valid AND gate.residue_valid,
    jsonb_build_object('candidate','supabase/migrations/20260906120000_transactional_workout_mutations.sql',
      'approved_sha256','5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084',
      'residue',to_jsonb(residue),
      'production_rollout_complete_only_if_all_rows_pass',true)
    FROM gate CROSS JOIN residue_state AS residue
)
SELECT checkpoint,invalid_count,passed,details,bool_and(passed) OVER() AS final_go
FROM checkpoint ORDER BY ordinal;
