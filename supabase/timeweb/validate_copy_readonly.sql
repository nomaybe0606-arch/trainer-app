-- Read-only quick inventory. Use scripts/timeweb/migrate.mjs verify for full row/ACL checksums.
WITH relations AS (
 SELECT n.nspname schema_name,c.relname table_name,c.relrowsecurity rls
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN('public','coachflow_private','supabase_migrations','auth','storage')
 AND c.relkind IN('r','p')
), counts AS (
 SELECT schema_name,table_name,rls,
 (xpath('/row/count/text()',query_to_xml(format('SELECT count(*) AS count FROM %I.%I',schema_name,table_name),false,true,'')))[1]::text::bigint row_count
 FROM relations
)
SELECT jsonb_build_object(
 'postgres',current_setting('server_version'),
 'public_table_count',(SELECT count(*) FROM relations WHERE schema_name='public'),
 'ledger',(SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations),
 'tables',(SELECT jsonb_agg(to_jsonb(counts) ORDER BY schema_name,table_name) FROM counts),
 'policy_checksum',(SELECT md5(coalesce(string_agg(to_jsonb(p)::text,'' ORDER BY schemaname,tablename,policyname),'')) FROM pg_policies p WHERE schemaname IN('public','coachflow_private')),
 'foreign_key_violations',jsonb_build_object(
  'clients_without_auth',(SELECT count(*) FROM public.clients c LEFT JOIN auth.users u ON u.id=c.trainer_id WHERE u.id IS NULL),
  'workouts_without_client',(SELECT count(*) FROM public.workouts w LEFT JOIN public.clients c ON c.id=w.client_id WHERE c.id IS NULL),
  'sets_without_exercise',(SELECT count(*) FROM public.workout_exercise_sets s LEFT JOIN public.workout_exercises e ON e.id=s.workout_exercise_id WHERE e.id IS NULL)
 )
) AS coachflow_copy_validation;
