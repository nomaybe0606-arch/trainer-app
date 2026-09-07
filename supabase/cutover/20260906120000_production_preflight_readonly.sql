/*
  Migration 32 production preflight: one strictly read-only statement.

  Run only against production coachFlow (ref hcmkxgdavtxeeekvucis) after
  confirming the Dashboard identity. SQL cannot expose the Supabase ref.
  This statement performs catalog and application-table reads only and does
  not invoke user-defined functions.

  Frozen candidate:
  supabase/migrations/20260906120000_transactional_workout_mutations.sql
  SHA-256: 5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084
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
    ('20260812120000'),('20260813120000'),('20260904120000'),
    ('20260904130000')
), remote_ledger AS (
  SELECT version::text AS version
  FROM supabase_migrations.schema_migrations
), ledger_duplicate AS (
  SELECT version, count(*)::bigint AS occurrence_count
  FROM remote_ledger GROUP BY version HAVING count(*) <> 1
), ledger_difference AS (
  SELECT 'unexpected'::text AS difference, version FROM (
    SELECT version FROM remote_ledger EXCEPT SELECT version FROM expected_ledger
  ) AS unexpected
  UNION ALL
  SELECT 'missing', version FROM (
    SELECT version FROM expected_ledger EXCEPT SELECT version FROM remote_ledger
  ) AS missing
), ledger_state AS (
  SELECT count(*)::bigint AS ledger_count, min(version) AS first_version,
    max(version) AS last_version,
    count(*) FILTER (WHERE version='20260906120000')::bigint AS migration_32_count,
    pg_catalog.md5(coalesce(string_agg(version,'' ORDER BY version),'')) AS fingerprint
  FROM remote_ledger
), required_column(table_name,column_name,type_oid,not_null) AS (
  VALUES
    ('clients'::text,'id'::text,'uuid'::regtype::oid,true),
    ('clients','trainer_id','uuid'::regtype::oid,true),
    ('exercise_library','id','uuid'::regtype::oid,true),
    ('exercise_library','trainer_id','uuid'::regtype::oid,false),
    ('exercise_library','is_custom','boolean'::regtype::oid,true),
    ('workout_templates','id','uuid'::regtype::oid,true),
    ('workout_templates','trainer_id','uuid'::regtype::oid,false),
    ('workout_templates','client_id','uuid'::regtype::oid,false),
    ('workout_templates','category','text'::regtype::oid,true),
    ('workout_templates','is_global','boolean'::regtype::oid,true),
    ('workouts','id','uuid'::regtype::oid,true),
    ('workouts','client_id','uuid'::regtype::oid,true),
    ('workouts','trainer_id','uuid'::regtype::oid,true),
    ('workouts','template_id','uuid'::regtype::oid,false),
    ('workouts','name','text'::regtype::oid,true),
    ('workouts','scheduled_date','date'::regtype::oid,false),
    ('workouts','scheduled_time','time'::regtype::oid,false),
    ('workouts','status','text'::regtype::oid,true),
    ('workouts','created_at','timestamptz'::regtype::oid,true),
    ('workouts','updated_at','timestamptz'::regtype::oid,true),
    ('workout_exercises','id','uuid'::regtype::oid,true),
    ('workout_exercises','workout_id','uuid'::regtype::oid,true),
    ('workout_exercises','exercise_id','uuid'::regtype::oid,true),
    ('workout_exercises','order_index','integer'::regtype::oid,true),
    ('workout_exercises','prescribed_sets','integer'::regtype::oid,true),
    ('workout_exercises','prescribed_reps','integer'::regtype::oid,true),
    ('workout_exercises','prescribed_rpe','numeric'::regtype::oid,false),
    ('workout_exercises','rest_seconds','integer'::regtype::oid,true),
    ('workout_exercises','notes','text'::regtype::oid,true),
    ('workout_exercises','is_substitution','boolean'::regtype::oid,true),
    ('workout_exercises','original_exercise_id','uuid'::regtype::oid,false),
    ('workout_exercise_sets','id','uuid'::regtype::oid,true),
    ('workout_exercise_sets','workout_exercise_id','uuid'::regtype::oid,true),
    ('workout_exercise_sets','set_number','integer'::regtype::oid,true),
    ('workout_exercise_sets','weight','numeric'::regtype::oid,true),
    ('workout_exercise_sets','reps','integer'::regtype::oid,true),
    ('workout_exercise_sets','rpe','numeric'::regtype::oid,false),
    ('workout_exercise_sets','completed','boolean'::regtype::oid,true)
), schema_issue(issue) AS (
  SELECT 'missing relation public.'||required.table_name
  FROM (VALUES ('clients'::text),('exercise_library'),('workout_templates'),
    ('workouts'),('workout_exercises'),('workout_exercise_sets')) required(table_name)
  WHERE to_regclass('public.'||required.table_name) IS NULL
  UNION ALL
  SELECT 'column drift public.'||required.table_name||'.'||required.column_name
  FROM required_column AS required
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid=to_regclass('public.'||required.table_name)
      AND attribute.attname=required.column_name
      AND attribute.atttypid=required.type_oid
      AND attribute.attnotnull=required.not_null
      AND attribute.attnum>0 AND NOT attribute.attisdropped
  )
  UNION ALL
  SELECT 'RLS drift public.'||required.table_name
  FROM (VALUES ('clients'::text),('exercise_library'),('workout_templates'),
    ('workouts'),('workout_exercises'),('workout_exercise_sets')) required(table_name)
  WHERE NOT coalesce((SELECT relation.relrowsecurity AND NOT relation.relforcerowsecurity
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid=to_regclass('public.'||required.table_name)),false)
  UNION ALL
  SELECT 'UUID default drift public.'||required.table_name||'.id'
  FROM (VALUES ('workouts'::text),('workout_exercises'),('workout_exercise_sets')) required(table_name)
  WHERE NOT coalesce((SELECT attribute.atthasdef
    FROM pg_catalog.pg_attribute AS attribute
    WHERE attribute.attrelid=to_regclass('public.'||required.table_name)
      AND attribute.attname='id' AND attribute.attnum>0 AND NOT attribute.attisdropped),false)
), expected_fk(source_table,source_column,target_table,delete_action) AS (
  VALUES
    ('workouts'::text,'client_id'::text,'clients'::text,'c'::"char"),
    ('workouts','template_id','workout_templates','n'::"char"),
    ('workout_exercises','workout_id','workouts','c'::"char"),
    ('workout_exercises','exercise_id','exercise_library','r'::"char"),
    ('workout_exercises','original_exercise_id','exercise_library','n'::"char"),
    ('workout_exercise_sets','workout_exercise_id','workout_exercises','c'::"char")
), fk_issue(issue) AS (
  SELECT format('%s.%s -> %s.id',expected.source_table,expected.source_column,expected.target_table)
  FROM expected_fk AS expected
  WHERE (SELECT count(*) FROM pg_catalog.pg_constraint AS constraint_row
    JOIN pg_catalog.pg_attribute AS source_attribute
      ON source_attribute.attrelid=constraint_row.conrelid
     AND constraint_row.conkey=ARRAY[source_attribute.attnum]::smallint[]
    JOIN pg_catalog.pg_attribute AS target_attribute
      ON target_attribute.attrelid=constraint_row.confrelid
     AND constraint_row.confkey=ARRAY[target_attribute.attnum]::smallint[]
    WHERE constraint_row.conrelid=to_regclass('public.'||expected.source_table)
      AND source_attribute.attname=expected.source_column
      AND constraint_row.confrelid=to_regclass('public.'||expected.target_table)
      AND target_attribute.attname='id' AND constraint_row.contype='f'
      AND constraint_row.convalidated AND NOT constraint_row.condeferrable
      AND NOT constraint_row.condeferred
      AND constraint_row.confdeltype=expected.delete_action
      AND constraint_row.confupdtype='a')<>1
    OR (SELECT count(*) FROM pg_catalog.pg_constraint AS constraint_row
      JOIN pg_catalog.pg_attribute AS source_attribute
        ON source_attribute.attrelid=constraint_row.conrelid
       AND constraint_row.conkey=ARRAY[source_attribute.attnum]::smallint[]
      WHERE constraint_row.conrelid=to_regclass('public.'||expected.source_table)
        AND source_attribute.attname=expected.source_column
        AND constraint_row.contype='f')<>1
), index_issue(issue) AS (
  SELECT 'workout exercise unique order index drift'
  WHERE (SELECT count(*) FROM pg_catalog.pg_indexes AS index_row
    WHERE index_row.schemaname='public' AND index_row.tablename='workout_exercises'
      AND index_row.indexname='workout_exercises_workout_order_idx'
      AND index_row.indexdef ILIKE 'CREATE UNIQUE INDEX%'
      AND index_row.indexdef ILIKE '%(workout_id, order_index)%')<>1
), current_role_state AS (
  SELECT role_row.oid,role_row.rolname,role_row.rolsuper,role_row.rolbypassrls,
    role_row.rolsuper OR role_row.rolbypassrls OR bool_and(relation.relowner=role_row.oid)
      AS can_access_all_required_relations
  FROM pg_catalog.pg_roles AS role_row
  CROSS JOIN pg_catalog.pg_class AS relation
  WHERE role_row.rolname=current_user AND relation.oid IN (
    to_regclass('public.clients'),to_regclass('public.exercise_library'),
    to_regclass('public.workout_templates'),to_regclass('public.workouts'),
    to_regclass('public.workout_exercises'),to_regclass('public.workout_exercise_sets'))
  GROUP BY role_row.oid,role_row.rolname,role_row.rolsuper,role_row.rolbypassrls
), prerequisite_issue(issue) AS (
  SELECT 'auth.uid() is absent' WHERE to_regprocedure('auth.uid()') IS NULL
  UNION ALL SELECT 'authenticated role is absent'
    WHERE NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='authenticated')
  UNION ALL SELECT 'anon role is absent'
    WHERE NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='anon')
  UNION ALL SELECT 'migration role cannot access every required relation'
    WHERE NOT coalesce((SELECT can_access_all_required_relations FROM current_role_state),false)
), namespace_issue(issue) AS (
  SELECT format('conflicting public function: %s(%s)',procedure_row.proname,
    pg_catalog.pg_get_function_identity_arguments(procedure_row.oid))
  FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid=procedure_row.pronamespace
  WHERE namespace.nspname='public' AND procedure_row.proname IN (
    'save_workout_plan_atomic','reschedule_workout_atomic',
    'replace_remaining_workout_sets_atomic')
), data_state AS (
  SELECT
    (SELECT count(*) FROM public.workouts AS workout
      LEFT JOIN public.clients AS client ON client.id=workout.client_id
      WHERE client.id IS NULL OR client.trainer_id IS DISTINCT FROM workout.trainer_id)::bigint
      AS invalid_client_count,
    (SELECT count(*) FROM public.workouts AS workout
      WHERE workout.template_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.workout_templates AS template
        WHERE template.id=workout.template_id AND (
          (template.trainer_id=workout.trainer_id AND NOT template.is_global
            AND pg_catalog.lower(pg_catalog.btrim(template.category))<>'global')
          OR (template.trainer_id IS NULL AND template.is_global))))::bigint
      AS invalid_template_count,
    (SELECT count(*) FROM public.workout_exercises AS workout_exercise
      WHERE NOT EXISTS (SELECT 1 FROM public.workouts AS workout
        JOIN public.exercise_library AS exercise ON exercise.id=workout_exercise.exercise_id
        WHERE workout.id=workout_exercise.workout_id AND (
          (exercise.trainer_id=workout.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom))))::bigint
      AS invalid_current_exercise_count,
    (SELECT count(*) FROM public.workout_exercises AS workout_exercise
      WHERE workout_exercise.original_exercise_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.workouts AS workout
        JOIN public.exercise_library AS exercise
          ON exercise.id=workout_exercise.original_exercise_id
        WHERE workout.id=workout_exercise.workout_id AND (
          (exercise.trainer_id=workout.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom))))::bigint
      AS invalid_original_exercise_count,
    (SELECT count(*) FROM public.workout_exercise_sets AS workout_set
      LEFT JOIN public.workout_exercises AS workout_exercise
        ON workout_exercise.id=workout_set.workout_exercise_id
      WHERE workout_exercise.id IS NULL)::bigint AS orphan_set_count
), order_state AS (
  SELECT
    (SELECT count(*) FROM public.workout_exercises WHERE order_index<0)::bigint
      AS negative_exercise_order_count,
    (SELECT count(*) FROM public.workout_exercises
      WHERE order_index BETWEEN -1000000 AND -1)::bigint
      AS legacy_negative_exercise_order_count,
    (SELECT count(*) FROM public.workout_exercises
      WHERE order_index<=-1000001)::bigint
      AS m32_sentinel_order_count,
    (SELECT count(*) FROM (SELECT workout_id,order_index
      FROM public.workout_exercises GROUP BY workout_id,order_index HAVING count(*)<>1) duplicate)::bigint
      AS duplicate_exercise_order_group_count,
    (SELECT count(*) FROM public.workout_exercise_sets WHERE set_number<1)::bigint
      AS invalid_set_number_count,
    (SELECT count(*) FROM (SELECT workout_exercise_id,set_number
      FROM public.workout_exercise_sets GROUP BY workout_exercise_id,set_number
      HAVING count(*)<>1) duplicate)::bigint AS duplicate_set_number_group_count,
    (SELECT count(*) FROM (SELECT trainer_id,client_id,scheduled_date,scheduled_time
      FROM public.workouts WHERE scheduled_date IS NOT NULL
        AND scheduled_time IS NOT NULL AND status<>'completed'
      GROUP BY trainer_id,client_id,scheduled_date,scheduled_time HAVING count(*)>1) collision)::bigint
      AS active_schedule_collision_group_count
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
), m31_function AS (
  SELECT procedure_row.oid,procedure_row.prosecdef,procedure_row.proconfig,
    owner_role.rolsuper OR owner_role.rolbypassrls AS owner_bypasses_rls
  FROM pg_catalog.pg_proc AS procedure_row
  JOIN pg_catalog.pg_roles AS owner_role ON owner_role.oid=procedure_row.proowner
  WHERE procedure_row.oid=to_regprocedure('public.validate_exercise_similarity_target()')
), m31_trigger AS (
  SELECT trigger_row.tgname,trigger_row.tgenabled,trigger_row.tgfoid,
    pg_catalog.pg_get_triggerdef(trigger_row.oid,true) AS definition
  FROM pg_catalog.pg_trigger AS trigger_row
  WHERE trigger_row.tgrelid=to_regclass('public.exercise_library')
    AND NOT trigger_row.tgisinternal
), dependency_data_state AS (
  SELECT
    (SELECT count(*) FROM public.exercise_library AS exercise
      WHERE NOT ((exercise.trainer_id IS NULL AND NOT exercise.is_custom)
        OR (exercise.trainer_id IS NOT NULL AND exercise.is_custom)))::bigint
      AS migration_29_exercise_row_issue_count,
    (SELECT count(*) FROM public.workout_templates AS template
      WHERE NOT ((template.trainer_id IS NULL AND template.is_global)
        OR (template.trainer_id IS NOT NULL AND NOT template.is_global
          AND pg_catalog.lower(pg_catalog.btrim(template.category))<>'global')))::bigint
      AS migration_29_template_row_issue_count,
    (SELECT count(*) FROM public.workout_template_exercises AS template_exercise
      LEFT JOIN public.workout_templates AS template ON template.id=template_exercise.template_id
      LEFT JOIN public.exercise_library AS exercise ON exercise.id=template_exercise.exercise_id
      WHERE NOT (((template.trainer_id IS NULL AND template.is_global)
          AND (exercise.trainer_id IS NULL AND NOT exercise.is_custom))
        OR ((template.trainer_id IS NOT NULL AND NOT template.is_global
            AND pg_catalog.lower(pg_catalog.btrim(template.category))<>'global')
          AND ((exercise.trainer_id=template.trainer_id AND exercise.is_custom)
            OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)))))::bigint
      AS migration_29_wte_issue_count,
    (SELECT count(*) FROM public.exercise_library AS source
      LEFT JOIN public.exercise_library AS target ON target.id=source.similar_exercise_id
      WHERE NOT (source.similar_exercise_id IS NULL OR (
        source.trainer_id IS NOT NULL AND source.is_custom
        AND source.similar_exercise_id IS DISTINCT FROM source.id
        AND target.id IS NOT NULL AND target.trainer_id IS NULL
        AND NOT target.is_custom)))::bigint AS migration_31_similarity_issue_count
), regression_state AS (
  SELECT policy.exercise_count=4
      AND policy.exercise_fingerprint='ba1c89f91824395a74e270bc98c324b5'
      AND policy.wte_count=4
      AND policy.wte_fingerprint='2de29b956c96d994fdd93e8a06806033'
      AND dependency.migration_29_exercise_row_issue_count=0
      AND dependency.migration_29_template_row_issue_count=0
      AND dependency.migration_29_wte_issue_count=0 AS migration_29_valid,
    policy.migration_30_count=12
      AND policy.migration_30_fingerprint='ea0184ded73e8ffc416946ef82e27d28' AS migration_30_valid,
    (SELECT count(*) FROM m31_function)=1 AND coalesce((SELECT prosecdef
      AND proconfig=ARRAY['search_path=pg_catalog']::text[] AND owner_bypasses_rls
      FROM m31_function),false)
      AND (SELECT count(*) FROM m31_trigger WHERE tgname='validate_exercise_similarity_target'
        AND tgenabled IN ('O','A') AND tgfoid=to_regprocedure(
          'public.validate_exercise_similarity_target()')
        AND definition ILIKE '%UPDATE OF id, trainer_id, is_custom, similar_exercise_id%')=1
      AND dependency.migration_31_similarity_issue_count=0 AS migration_31_valid,
    to_jsonb(dependency) AS dependency_data_counts
  FROM policy_state AS policy CROSS JOIN dependency_data_state AS dependency
), residue_state AS (
  SELECT
    (to_regnamespace('phase1c_m31_concurrency') IS NOT NULL)::integer::bigint AS helper_schema_count,
    (SELECT count(*) FROM auth.users WHERE email LIKE 'm32-%@coachflow.invalid')::bigint AS auth_fixture_count,
    (SELECT count(*) FROM public.clients WHERE id::text LIKE 'c1320000-%')::bigint AS client_fixture_count,
    (SELECT count(*) FROM public.workouts WHERE id::text LIKE 'c1320000-%')::bigint AS workout_fixture_count
), gate AS (
  SELECT
    current_database()='postgres' AND current_user='postgres'
      AND coalesce(role_state.can_access_all_required_relations,false) AS identity_valid,
    residue.helper_schema_count+residue.auth_fixture_count+residue.client_fixture_count
      +residue.workout_fixture_count=0 AS residue_valid,
    ledger.ledger_count=31 AND ledger.first_version='20260526000000'
      AND ledger.last_version='20260904130000' AND ledger.migration_32_count=0
      AND NOT EXISTS(SELECT 1 FROM ledger_duplicate)
      AND NOT EXISTS(SELECT 1 FROM ledger_difference) AS ledger_valid,
    NOT EXISTS(SELECT 1 FROM schema_issue) AS schema_valid,
    NOT EXISTS(SELECT 1 FROM fk_issue) AND NOT EXISTS(SELECT 1 FROM index_issue)
      AND NOT EXISTS(SELECT 1 FROM prerequisite_issue) AS prerequisite_valid,
    data.invalid_client_count+data.invalid_template_count
      +data.invalid_current_exercise_count+data.invalid_original_exercise_count
      +data.orphan_set_count=0 AS data_valid,
    ordering.m32_sentinel_order_count+ordering.duplicate_exercise_order_group_count
      +ordering.invalid_set_number_count+ordering.duplicate_set_number_group_count
      +ordering.active_schedule_collision_group_count=0 AS blocking_order_valid,
    regression.migration_29_valid AND regression.migration_30_valid
      AND regression.migration_31_valid AS regression_valid,
    NOT EXISTS(SELECT 1 FROM namespace_issue) AS namespace_valid
  FROM ledger_state AS ledger CROSS JOIN current_role_state AS role_state
  CROSS JOIN residue_state AS residue CROSS JOIN data_state AS data
  CROSS JOIN order_state AS ordering CROSS JOIN regression_state AS regression
), checkpoint AS (
  SELECT 1 AS ordinal,'01_production_identity_and_residue'::text AS checkpoint,
    ((NOT gate.identity_valid)::integer+(NOT gate.residue_valid)::integer)::bigint AS invalid_count,
    gate.identity_valid AND gate.residue_valid AS passed,
    jsonb_build_object('current_database',current_database(),'current_user',current_user,
      'required_project','coachFlow','required_ref','hcmkxgdavtxeeekvucis',
      'dashboard_confirmation_required',true,'residue',to_jsonb(residue)) AS details
  FROM gate CROSS JOIN residue_state AS residue
  UNION ALL
  SELECT 2,'02_ledger_exact_1_to_31_and_32_absent',
    ((SELECT count(*) FROM ledger_duplicate)+(SELECT count(*) FROM ledger_difference)
      +CASE WHEN ledger.ledger_count=31 AND ledger.migration_32_count=0 THEN 0 ELSE 1 END)::bigint,
    gate.ledger_valid,jsonb_build_object('ledger_count',ledger.ledger_count,
      'first_version',ledger.first_version,'last_version',ledger.last_version,
      'migration_32_count',ledger.migration_32_count,'fingerprint',ledger.fingerprint)
  FROM ledger_state AS ledger CROSS JOIN gate
  UNION ALL
  SELECT 3,'03_required_schema_and_rls',(SELECT count(*) FROM schema_issue),gate.schema_valid,
    jsonb_build_object('issues',coalesce((SELECT jsonb_agg(schema_issue.issue ORDER BY schema_issue.issue)
      FROM schema_issue),'[]'::jsonb)) FROM gate
  UNION ALL
  SELECT 4,'04_fk_index_auth_and_owner_prerequisites',
    ((SELECT count(*) FROM fk_issue)+(SELECT count(*) FROM index_issue)
      +(SELECT count(*) FROM prerequisite_issue))::bigint,gate.prerequisite_valid,
    jsonb_build_object('fk_issues',coalesce((SELECT jsonb_agg(fk_issue.issue ORDER BY fk_issue.issue)
      FROM fk_issue),'[]'::jsonb),'index_issues',coalesce((SELECT jsonb_agg(index_issue.issue ORDER BY index_issue.issue)
      FROM index_issue),'[]'::jsonb),'prerequisite_issues',coalesce((SELECT jsonb_agg(prerequisite_issue.issue ORDER BY prerequisite_issue.issue)
      FROM prerequisite_issue),'[]'::jsonb)) FROM gate
  UNION ALL
  SELECT 5,'05_tenant_and_reference_data_shape',
    data.invalid_client_count+data.invalid_template_count+data.invalid_current_exercise_count
      +data.invalid_original_exercise_count+data.orphan_set_count,gate.data_valid,to_jsonb(data)
  FROM data_state AS data CROSS JOIN gate
  UNION ALL
  SELECT 6,'06_order_and_schedule_collision_shape',
    ordering.m32_sentinel_order_count+ordering.duplicate_exercise_order_group_count
      +ordering.invalid_set_number_count+ordering.duplicate_set_number_group_count
      +ordering.active_schedule_collision_group_count,gate.blocking_order_valid,
    to_jsonb(ordering)||jsonb_build_object(
      'blocking_issue_count',ordering.m32_sentinel_order_count
        +ordering.duplicate_exercise_order_group_count
        +ordering.invalid_set_number_count
        +ordering.duplicate_set_number_group_count
        +ordering.active_schedule_collision_group_count,
      'legacy_nonblocking_issue_count',ordering.legacy_negative_exercise_order_count,
      'legacy_negative_order_classification','WARN / NON-BLOCKING',
      'legacy_negative_order_range','-1000000 through -1',
      'm32_transactional_sentinel_range','<= -1000001',
      'legacy_cleanup_deferred',true)
  FROM order_state AS ordering CROSS JOIN gate
  UNION ALL
  SELECT 7,'07_migrations_29_to_31_dependency_regression',
    ((NOT regression.migration_29_valid)::integer+(NOT regression.migration_30_valid)::integer
      +(NOT regression.migration_31_valid)::integer)::bigint,gate.regression_valid,to_jsonb(regression)
  FROM regression_state AS regression CROSS JOIN gate
  UNION ALL
  SELECT 8,'08_migration_32_function_namespace_absent',
    (SELECT count(*) FROM namespace_issue),gate.namespace_valid,
    jsonb_build_object('issues',coalesce((SELECT jsonb_agg(namespace_issue.issue ORDER BY namespace_issue.issue)
      FROM namespace_issue),'[]'::jsonb),'expected_new_function_count',3) FROM gate
  UNION ALL
  SELECT 9,'09_frozen_candidate_compatibility',
    ((NOT gate.identity_valid)::integer+(NOT gate.residue_valid)::integer
      +(NOT gate.ledger_valid)::integer+(NOT gate.schema_valid)::integer
      +(NOT gate.prerequisite_valid)::integer+(NOT gate.data_valid)::integer
      +(NOT gate.blocking_order_valid)::integer+(NOT gate.regression_valid)::integer
      +(NOT gate.namespace_valid)::integer)::bigint,
    gate.identity_valid AND gate.residue_valid AND gate.ledger_valid AND gate.schema_valid
      AND gate.prerequisite_valid AND gate.data_valid AND gate.blocking_order_valid
      AND gate.regression_valid AND gate.namespace_valid,
    jsonb_build_object('candidate','supabase/migrations/20260906120000_transactional_workout_mutations.sql',
      'approved_sha256','5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084',
      'candidate_modification_needed',false,'data_rewrite_needed',false,
      'legacy_negative_order_rows_are_candidate_blockers',false,
      'legacy_negative_order_rows_remain_reported',true,
      'ledger_write_authorized',false,'approved_next_action','STOP and report preflight result')
  FROM gate
)
SELECT checkpoint,invalid_count,passed,details,
  bool_and(passed) OVER() AS preflight_go
FROM checkpoint ORDER BY ordinal;
