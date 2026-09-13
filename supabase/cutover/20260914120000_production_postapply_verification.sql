-- Read-only. Run only after 20260914120000_production_apply.sql commits.
-- Return every result row, including policy predicates and the final OVERALL row.
WITH
  target AS (
    SELECT to_regclass('public.trainer_favorite_exercises') AS table_oid
  ),
  color_column AS (
    SELECT data_type, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'clients' AND column_name = 'color_label'
  ),
  color_constraint AS (
    SELECT c.convalidated, pg_get_constraintdef(c.oid) AS definition
    FROM pg_constraint AS c
    WHERE c.conrelid = to_regclass('public.clients')
      AND c.conname = 'clients_color_label_palette_check' AND c.contype = 'c'
  ),
  favorite_constraints AS (
    SELECT c.contype, c.conname, c.conkey, c.confrelid, c.confdeltype,
           pg_get_constraintdef(c.oid) AS definition
    FROM pg_constraint AS c
    WHERE c.conrelid = (SELECT table_oid FROM target)
  ),
  favorite_fks AS (
    SELECT a.attname AS column_name, c.confrelid, c.confdeltype, c.definition
    FROM favorite_constraints AS c
    JOIN pg_attribute AS a
      ON a.attrelid = (SELECT table_oid FROM target) AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
  ),
  privilege_matrix AS (
    SELECT role_name,
           jsonb_build_object(
             'SELECT', has_table_privilege(role_name::name, (SELECT table_oid::oid FROM target), 'SELECT'),
             'INSERT', has_table_privilege(role_name::name, (SELECT table_oid::oid FROM target), 'INSERT'),
             'UPDATE', has_table_privilege(role_name::name, (SELECT table_oid::oid FROM target), 'UPDATE'),
             'DELETE', has_table_privilege(role_name::name, (SELECT table_oid::oid FROM target), 'DELETE'),
             'TRUNCATE', has_table_privilege(role_name::name, (SELECT table_oid::oid FROM target), 'TRUNCATE'),
             'REFERENCES', has_table_privilege(role_name::name, (SELECT table_oid::oid FROM target), 'REFERENCES'),
             'TRIGGER', has_table_privilege(role_name::name, (SELECT table_oid::oid FROM target), 'TRIGGER')
           ) AS actual
    FROM (VALUES ('anon'), ('authenticated')) AS roles(role_name)
  ),
  expected_policies AS (
    SELECT * FROM (VALUES
      ('Trainers read own favorite exercises', 'SELECT'),
      ('Trainers favorite permitted exercises', 'INSERT'),
      ('Trainers remove own favorite exercises', 'DELETE')
    ) AS expected(policyname, cmd)
  ),
  policies AS (
    SELECT policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'trainer_favorite_exercises'
  ),
  checks AS (
    SELECT 10 AS ord, 'schema'::text AS section, 'clients.color_label'::text AS item,
           COALESCE((SELECT format('type=%s; nullable=%s; default=%s',
             data_type, is_nullable, COALESCE(column_default, 'NULL')) FROM color_column), 'MISSING') AS observed,
           'type=text; nullable=YES; default=NULL'::text AS expected,
           (SELECT count(*) = 1 AND bool_and(data_type = 'text' AND is_nullable = 'YES' AND column_default IS NULL)
            FROM color_column) AS passed
    UNION ALL
    SELECT 20, 'schema', 'clients color CHECK',
           COALESCE((SELECT definition FROM color_constraint), 'MISSING'),
           'validated CHECK: NULL or nine curated colors',
           (SELECT count(*) = 1 AND bool_and(
             convalidated
             AND position('color_label' IN definition) > 0
             AND position('IS NULL' IN definition) > 0
             AND NOT EXISTS (
               SELECT 1 FROM unnest(ARRAY[
                 'violet','blue','cyan','green','olive','amber','orange','rose','neutral'
               ]) AS palette(color)
               WHERE position(quote_literal(palette.color) IN definition) = 0
             )
           ) FROM color_constraint)
    UNION ALL
    SELECT 30, 'favorites', 'table exists',
           COALESCE((SELECT table_oid::text FROM target), 'MISSING'),
           'trainer_favorite_exercises',
           (SELECT table_oid IS NOT NULL FROM target)
    UNION ALL
    SELECT 40, 'favorites', 'primary key',
           COALESCE((SELECT definition FROM favorite_constraints WHERE contype = 'p'), 'MISSING'),
           'PRIMARY KEY (trainer_id, exercise_id)',
           (SELECT count(*) = 1 AND bool_and(definition = 'PRIMARY KEY (trainer_id, exercise_id)')
            FROM favorite_constraints WHERE contype = 'p')
    UNION ALL
    SELECT 50, 'favorites', 'foreign keys / delete behavior',
           COALESCE((SELECT jsonb_agg(jsonb_build_object(
             'column', column_name, 'references', confrelid::regclass::text,
             'on_delete', CASE confdeltype WHEN 'c' THEN 'CASCADE' ELSE confdeltype::text END
           ) ORDER BY column_name)::text FROM favorite_fks), '[]'),
           'trainer_id -> auth.users CASCADE; exercise_id -> exercise_library CASCADE',
           (SELECT count(*) = 2
             AND count(*) FILTER (WHERE column_name = 'trainer_id'
               AND confrelid = to_regclass('auth.users') AND confdeltype = 'c') = 1
             AND count(*) FILTER (WHERE column_name = 'exercise_id'
               AND confrelid = to_regclass('public.exercise_library') AND confdeltype = 'c') = 1
            FROM favorite_fks)
    UNION ALL
    SELECT 60, 'favorites', 'RLS enabled',
           COALESCE((SELECT relrowsecurity::text FROM pg_class
             WHERE oid = (SELECT table_oid FROM target)), 'MISSING'),
           'true',
           COALESCE((SELECT relrowsecurity FROM pg_class
             WHERE oid = (SELECT table_oid FROM target)), false)
    UNION ALL
    SELECT 70, 'privileges', 'anon',
           (SELECT actual::text FROM privilege_matrix WHERE role_name = 'anon'),
           '{"SELECT":false,"INSERT":false,"UPDATE":false,"DELETE":false,"TRUNCATE":false,"REFERENCES":false,"TRIGGER":false}',
           (SELECT actual = jsonb_build_object(
             'SELECT',false,'INSERT',false,'UPDATE',false,'DELETE',false,
             'TRUNCATE',false,'REFERENCES',false,'TRIGGER',false
           ) FROM privilege_matrix WHERE role_name = 'anon')
    UNION ALL
    SELECT 80, 'privileges', 'authenticated',
           (SELECT actual::text FROM privilege_matrix WHERE role_name = 'authenticated'),
           '{"SELECT":true,"INSERT":true,"UPDATE":false,"DELETE":true,"TRUNCATE":false,"REFERENCES":false,"TRIGGER":false}',
           (SELECT actual = jsonb_build_object(
             'SELECT',true,'INSERT',true,'UPDATE',false,'DELETE',true,
             'TRUNCATE',false,'REFERENCES',false,'TRIGGER',false
           ) FROM privilege_matrix WHERE role_name = 'authenticated')
    UNION ALL
    SELECT 90, 'policies', 'exact policy set',
           COALESCE((SELECT string_agg(policyname || ':' || cmd, '; ' ORDER BY policyname) FROM policies), 'NONE'),
           'exactly SELECT, INSERT, DELETE policies for authenticated',
           (SELECT count(*) = 3 FROM policies)
           AND NOT EXISTS (
             SELECT 1 FROM policies AS p
             LEFT JOIN expected_policies AS e ON e.policyname = p.policyname AND e.cmd = p.cmd
             WHERE e.policyname IS NULL
           )
    UNION ALL
    SELECT 100 + row_number() OVER (ORDER BY e.policyname)::int,
           'policy', e.policyname,
           COALESCE(jsonb_build_object(
             'cmd', p.cmd, 'roles', p.roles, 'permissive', p.permissive,
             'using', p.qual, 'with_check', p.with_check
           )::text, 'MISSING'),
           e.cmd || '; authenticated; own trainer_id'
             || CASE WHEN e.cmd = 'INSERT' THEN '; permitted exercise' ELSE '' END,
           COALESCE(
             p.cmd = e.cmd AND p.roles = ARRAY['authenticated'::name]
             AND p.permissive = 'PERMISSIVE'
             AND CASE e.cmd
               WHEN 'INSERT' THEN p.with_check LIKE '%trainer_id%'
                 AND p.with_check LIKE '%auth.uid()%'
                 AND p.with_check LIKE '%is_archived%'
                 AND p.with_check LIKE '%is_custom%'
               ELSE p.qual LIKE '%trainer_id%' AND p.qual LIKE '%auth.uid()%'
             END,
             false
           )
    FROM expected_policies AS e
    LEFT JOIN policies AS p ON p.policyname = e.policyname
    UNION ALL
    SELECT 200, 'ledger', 'M35 not recorded by SQL Editor apply',
           (SELECT count(*)::text FROM supabase_migrations.schema_migrations
            WHERE version::text = '20260914120000'),
           '0; separate metadata step only after factual verification',
           (SELECT count(*) = 0 FROM supabase_migrations.schema_migrations
            WHERE version::text = '20260914120000')
  )
SELECT ord, section, item, observed, expected, passed FROM checks
UNION ALL
SELECT 999, 'OVERALL', 'post-apply catalog/privilege qualification',
       CASE WHEN bool_and(passed) THEN 'PASS; runtime A/B/anon RLS still unverified'
            ELSE 'FAIL; stop before ledger repair' END,
       'all rows passed = true', bool_and(passed)
FROM checks
ORDER BY ord;
