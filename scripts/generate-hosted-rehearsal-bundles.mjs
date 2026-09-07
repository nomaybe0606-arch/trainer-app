import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadMigrations, migrationsDirectory } from './lib/migrations.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = resolve(
  repositoryRoot,
  'supabase/attestation/remote_baseline_20260812120000.json',
);
const firstBundlePath = resolve(
  repositoryRoot,
  'supabase/rehearsal/hosted_apply_01_23_empty_ledger.sql',
);
const lastBundlePath = resolve(
  repositoryRoot,
  'supabase/rehearsal/hosted_apply_24_28_empty_ledger.sql',
);
const candidateBundlePath = resolve(
  repositoryRoot,
  'supabase/rehearsal/hosted_apply_24_29_candidate.sql',
);

const checkOnly = process.argv.slice(2).includes('--check');
const sha256 = value => createHash('sha256').update(value).digest('hex');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const migrations = loadMigrations();

assert.equal(manifest.migrations.length, 28);
assert(
  migrations.length >= 29,
  'Historical migration-29 rehearsal requires at least the first 29 migrations',
);
assert.equal(migrations[28].version, '20260813120000');
assert.equal(manifest.pending_migration.version, migrations[28].version);
assert.equal(manifest.pending_migration.filename, migrations[28].filename);
assert.equal(
  sha256(readFileSync(resolve(migrationsDirectory, migrations[28].filename))),
  manifest.pending_migration.sha256,
  `Pending migration hash changed: ${migrations[28].filename}`,
);

manifest.migrations.forEach((entry, index) => {
  const migration = migrations[index];
  assert.equal(migration.version, entry.version);
  assert.equal(migration.filename, entry.filename);
  assert.equal(
    sha256(readFileSync(resolve(migrationsDirectory, migration.filename))),
    entry.sha256,
    `Accepted migration hash changed: ${migration.filename}`,
  );
});

const transactionIncompatiblePattern = /^\s*(?:begin|commit|rollback)\s*;|^\s*vacuum\b|^\s*reindex\b|^\s*create\s+(?:unique\s+)?index\s+concurrently\b|^\s*drop\s+index\s+concurrently\b|^\s*alter\s+system\b|^\s*create\s+database\b|^\s*drop\s+database\b|^\s*refresh\s+materialized\s+view\s+concurrently\b/im;
for (const migration of migrations) {
  assert.equal(
    transactionIncompatiblePattern.test(migration.sql),
    false,
    `Migration cannot be wrapped by the rehearsal transaction: ${migration.filename}`,
  );
  assert.equal(
    /\bsupabase_migrations\b|\bschema_migrations\b/i.test(migration.sql),
    false,
    `Accepted migration unexpectedly touches migration metadata: ${migration.filename}`,
  );
}

const attestedMigrations = [...manifest.migrations, manifest.pending_migration];

const renderSections = selectedMigrations => selectedMigrations.map((migration, index) => {
  const ordinal = String(index + 1).padStart(2, '0');
  const total = String(selectedMigrations.length).padStart(2, '0');
  const attestation = attestedMigrations.find(entry => entry.version === migration.version);
  assert(attestation, `Missing attested hash for ${migration.filename}`);
  const hashLabel = migration.version === manifest.pending_migration.version
    ? 'Candidate SHA-256'
    : 'Accepted SHA-256';
  return `-- ============================================================================\n` +
    `-- Migration: ${migration.filename}\n` +
    `-- Bundle position: ${ordinal}/${total}\n` +
    `-- ${hashLabel}: ${attestation.sha256}\n` +
    `-- ============================================================================\n\n` +
    migration.sql;
}).join('\n');

const commonHeader = (title, firstVersion, lastVersion, includesCandidate = false) => `/*
  ${title}

  AUTO-GENERATED. DO NOT EDIT BY HAND.

  This script is only for the disposable hosted project used by
  the hosted rehearsal procedures. It is deliberately incompatible with the
  accepted production database: its opening guard requires an absent migration
  ledger and the exact disposable state documented for this stage.

  Canonical migration range: ${firstVersion} through ${lastVersion}.
  ${includesCandidate
    ? `The pending 20260813120000 candidate is present with SHA-256
  ${manifest.pending_migration.sha256}.`
    : 'The pending 20260813120000 migration is not present.'}
  No statement writes supabase_migrations.schema_migrations.
  The whole bundle runs in one explicit transaction; any error rolls it back.

  IMPORTANT: clear any SQL Editor selection and run this whole file unchanged.
  If the UI reports a timeout, disconnect or no final result row, do not rerun
  it. First inspect the database with a separate read-only state probe because
  the COMMIT might already have succeeded.
*/

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '5min';
SET LOCAL search_path = public, extensions;
`;

const firstPreflight = `
DO $hosted_first23_preflight$
DECLARE
  application_relations constant text[] := ARRAY[
    'trainer_profiles',
    'clients',
    'exercise_library',
    'workout_templates',
    'workout_template_exercises',
    'workouts',
    'workout_exercises',
    'workout_exercise_sets',
    'client_measurements',
    'trainer_hidden_exercises',
    'user_roles',
    'feedback'
  ];
  found_relations text[];
BEGIN
  IF current_user::text <> 'postgres'
     OR current_database() <> 'postgres'
     OR current_setting('server_version_num')::integer / 10000 <> 17
     OR pg_is_in_recovery() THEN
    RAISE EXCEPTION
      'Refused: expected postgres on a writable PostgreSQL 17 disposable database';
  END IF;

  IF to_regclass('auth.users') IS NULL
     OR to_regrole('anon') IS NULL
     OR to_regrole('authenticated') IS NULL
     OR to_regrole('service_role') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'Refused: Supabase Auth/runtime prerequisites are missing';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_extension AS extension_row
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = extension_row.extnamespace
    WHERE extension_row.extname = 'pgcrypto'
      AND namespace.nspname = 'extensions'
  ) THEN
    RAISE EXCEPTION 'Refused: pgcrypto is not installed in extensions';
  END IF;

  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION
      'Refused: disposable first-23 bundle requires an absent migration ledger';
  END IF;

  SELECT array_agg(candidate.name ORDER BY candidate.name)
  INTO found_relations
  FROM unnest(application_relations) AS candidate(name)
  WHERE to_regclass(pg_catalog.format('public.%I', candidate.name)) IS NOT NULL;

  IF found_relations IS NOT NULL THEN
    RAISE EXCEPTION 'Refused: CoachFlow relations already exist: %', found_relations;
  END IF;

  IF to_regprocedure('public.set_updated_at()') IS NOT NULL
     OR to_regprocedure('public.create_trainer_profile_for_auth_user()') IS NOT NULL
     OR to_regprocedure('public.delete_trainer_account()') IS NOT NULL
     OR to_regprocedure('public.create_default_user_role()') IS NOT NULL
     OR to_regprocedure('public.is_admin()') IS NOT NULL THEN
    RAISE EXCEPTION 'Refused: CoachFlow function residue exists';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS trigger_row
    JOIN pg_catalog.pg_class AS relation
      ON relation.oid = trigger_row.tgrelid
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'auth'
      AND relation.relname = 'users'
      AND NOT trigger_row.tgisinternal
      AND trigger_row.tgname IN (
        'create_trainer_profile_on_auth_user',
        'create_default_role_on_auth_user'
      )
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename::text = ANY(application_relations)
  ) THEN
    RAISE EXCEPTION 'Refused: CoachFlow trigger or policy residue exists';
  END IF;

  IF (SELECT count(*) FROM auth.users) <> 0 THEN
    RAISE EXCEPTION
      'Refused: first-23 bundle requires zero Auth users in the disposable project';
  END IF;
END
$hosted_first23_preflight$;
`;

const firstPostflight = `
DO $hosted_first23_postflight$
DECLARE
  actual_tables integer;
  actual_columns integer;
  actual_indexes integer;
  actual_policies integer;
  actual_functions integer;
  actual_triggers integer;
  actual_constraints integer;
  actual_unvalidated_auth_fks integer;
  actual_rls_enabled integer;
  actual_rls_forced integer;
  actual_system_exercises integer;
  actual_total_exercises integer;
  actual_templates integer;
  actual_total_templates integer;
  actual_template_children integer;
  actual_total_template_children integer;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION 'First-23 bundle unexpectedly created a migration ledger';
  END IF;

  SELECT count(DISTINCT relation.oid)::integer, count(attribute.attnum)::integer
  INTO actual_tables, actual_columns
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
   AND attribute.attnum > 0
   AND NOT attribute.attisdropped
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(DISTINCT index_relation.oid)::integer
  INTO actual_indexes
  FROM pg_catalog.pg_index AS index_row
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = index_row.indrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = table_relation.relnamespace
  JOIN pg_catalog.pg_class AS index_relation
    ON index_relation.oid = index_row.indexrelid
  WHERE namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')
    AND table_relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises'
    );

  SELECT count(*)::integer
  INTO actual_policies
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises'
    );

  SELECT count(*)::integer
  INTO actual_functions
  FROM pg_catalog.pg_proc AS function_row
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = function_row.pronamespace
  WHERE namespace.nspname = 'public'
    AND function_row.prokind = 'f'
    AND function_row.proname IN (
      'set_updated_at',
      'create_trainer_profile_for_auth_user',
      'delete_trainer_account',
      'create_default_user_role',
      'is_admin'
    );

  SELECT count(*)::integer
  INTO actual_constraints
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises'
    );

  SELECT count(*)::integer
  INTO actual_unvalidated_auth_fks
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_class AS referenced_relation
    ON referenced_relation.oid = constraint_row.confrelid
  JOIN pg_catalog.pg_namespace AS referenced_namespace
    ON referenced_namespace.oid = referenced_relation.relnamespace
  WHERE constraint_row.contype = 'f'
    AND NOT constraint_row.convalidated
    AND namespace.nspname = 'public'
    AND referenced_namespace.nspname = 'auth'
    AND referenced_relation.relname = 'users'
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workouts'
    );

  SELECT
    count(*) FILTER (WHERE relation.relrowsecurity)::integer,
    count(*) FILTER (WHERE relation.relforcerowsecurity)::integer
  INTO actual_rls_enabled, actual_rls_forced
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises'
    );

  SELECT count(*)::integer
  INTO actual_triggers
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = trigger_row.tgrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE NOT trigger_row.tgisinternal
    AND (
      namespace.nspname = 'public'
      OR (namespace.nspname = 'auth' AND relation.relname = 'users')
    )
    AND trigger_row.tgname IN (
      'set_trainer_profiles_updated_at',
      'set_clients_updated_at',
      'set_exercise_library_updated_at',
      'set_workout_templates_updated_at',
      'set_workout_template_exercises_updated_at',
      'set_workouts_updated_at',
      'set_workout_exercises_updated_at',
      'set_workout_exercise_sets_updated_at',
      'create_trainer_profile_on_auth_user',
      'set_user_roles_updated_at',
      'create_default_role_on_auth_user',
      'set_feedback_updated_at'
    );

  SELECT count(*)::integer
  INTO actual_system_exercises
  FROM public.exercise_library
  WHERE trainer_id IS NULL AND is_custom = false;

  SELECT count(*)::integer
  INTO actual_total_exercises
  FROM public.exercise_library;

  SELECT count(*)::integer
  INTO actual_templates
  FROM public.workout_templates
  WHERE trainer_id IS NULL AND is_global = true;

  SELECT count(*)::integer
  INTO actual_total_templates
  FROM public.workout_templates;

  SELECT count(*)::integer
  INTO actual_template_children
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  WHERE template.trainer_id IS NULL AND template.is_global = true;

  SELECT count(*)::integer
  INTO actual_total_template_children
  FROM public.workout_template_exercises;

  IF actual_tables <> 10
     OR actual_columns <> 110
     OR actual_indexes <> 30
     OR actual_policies <> 13
     OR actual_functions <> 3
     OR actual_triggers <> 9
     OR actual_constraints <> 30
     OR actual_unvalidated_auth_fks <> 5
     OR actual_rls_enabled <> 10
     OR actual_rls_forced <> 0
     OR actual_system_exercises <> 35
     OR actual_total_exercises <> 35
     OR actual_templates <> 7
     OR actual_total_templates <> 7
     OR actual_template_children <> 24
     OR actual_total_template_children <> 24
     OR (SELECT count(*) FROM auth.users) <> 0
     OR EXISTS (SELECT 1 FROM public.trainer_profiles)
     OR EXISTS (SELECT 1 FROM public.clients)
     OR EXISTS (SELECT 1 FROM public.workouts)
     OR EXISTS (SELECT 1 FROM public.workout_exercises)
     OR EXISTS (SELECT 1 FROM public.workout_exercise_sets)
     OR EXISTS (SELECT 1 FROM public.client_measurements)
     OR EXISTS (SELECT 1 FROM public.trainer_hidden_exercises)
     OR EXISTS (
       SELECT 1
       FROM public.exercise_library
       WHERE trainer_id IS NOT NULL
          OR id = '33333333-3333-4333-8333-000000000072'::uuid
          OR lower(btrim(name)) = lower(btrim('Приседания в Смите'))
     ) THEN
    RAISE EXCEPTION
      'First-23 postflight mismatch: tables %, columns %, indexes %, policies %, functions %, triggers %, constraints %, auth FKs %, RLS %/%, exercises %/%, templates %/%, children %/%',
      actual_tables,
      actual_columns,
      actual_indexes,
      actual_policies,
      actual_functions,
      actual_triggers,
      actual_constraints,
      actual_unvalidated_auth_fks,
      actual_rls_enabled,
      actual_rls_forced,
      actual_system_exercises,
      actual_total_exercises,
      actual_templates,
      actual_total_templates,
      actual_template_children,
      actual_total_template_children;
  END IF;
END
$hosted_first23_postflight$;

COMMIT;

SELECT
  'hosted_first23_empty_ledger'::text AS check_name,
  to_regclass('supabase_migrations.schema_migrations')::text AS ledger_relation,
  (SELECT count(*) FROM auth.users) AS auth_users,
  (SELECT count(*) FROM public.exercise_library
   WHERE trainer_id IS NULL AND is_custom = false) AS system_exercises,
  (SELECT count(*) FROM public.workout_templates
   WHERE trainer_id IS NULL AND is_global = true) AS global_templates,
  (SELECT count(*)
   FROM public.workout_template_exercises AS template_exercise
   JOIN public.workout_templates AS template
     ON template.id = template_exercise.template_id
   WHERE template.trainer_id IS NULL AND template.is_global = true) AS template_children;
`;

const lastPreflight = `
DO $hosted_last5_preflight$
DECLARE
  actual_tables integer;
  actual_system_exercises integer;
  actual_templates integer;
  actual_template_children integer;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION
      'Refused: last-five bundle requires an absent migration ledger';
  END IF;

  SELECT count(*)::integer
  INTO actual_tables
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(*)::integer
  INTO actual_system_exercises
  FROM public.exercise_library
  WHERE trainer_id IS NULL AND is_custom = false;

  SELECT count(*)::integer
  INTO actual_templates
  FROM public.workout_templates
  WHERE trainer_id IS NULL AND is_global = true;

  SELECT count(*)::integer
  INTO actual_template_children
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  WHERE template.trainer_id IS NULL AND template.is_global = true;

  IF actual_tables <> 10
     OR actual_system_exercises <> 35
     OR actual_templates <> 7
     OR actual_template_children <> 24
     OR (SELECT count(*) FROM auth.users) <> 1
     OR (SELECT count(*) FROM public.trainer_profiles) <> 1
     OR (SELECT count(*) FROM public.exercise_library) <> 36
     OR (SELECT count(*) FROM public.exercise_library
         WHERE id = 'dad30000-0000-4000-8000-000000000001'::uuid
           AND trainer_id IS NOT NULL
           AND is_custom = true
           AND is_archived = false
           AND lower(btrim(name)) = lower(btrim('Приседания в Смите'))) <> 1
     OR EXISTS (SELECT 1 FROM public.clients)
     OR EXISTS (SELECT 1 FROM public.workouts)
     OR EXISTS (SELECT 1 FROM public.workout_exercises)
     OR EXISTS (SELECT 1 FROM public.workout_exercise_sets)
     OR EXISTS (SELECT 1 FROM public.client_measurements)
     OR EXISTS (SELECT 1 FROM public.trainer_hidden_exercises)
     OR EXISTS (
       SELECT 1
       FROM public.exercise_library
       WHERE id = '33333333-3333-4333-8333-000000000072'::uuid
     ) THEN
    RAISE EXCEPTION
      'Last-five preflight mismatch: tables %, system exercises %, templates %, children %',
      actual_tables,
      actual_system_exercises,
      actual_templates,
      actual_template_children;
  END IF;
END
$hosted_last5_preflight$;
`;

const lastPostflight = `
DO $hosted_last5_postflight$
DECLARE
  actual_tables integer;
  actual_columns integer;
  actual_indexes integer;
  actual_policies integer;
  actual_functions integer;
  actual_triggers integer;
  actual_constraints integer;
  actual_system_exercises integer;
  actual_templates integer;
  actual_template_children integer;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION 'Last-five bundle unexpectedly created a migration ledger';
  END IF;

  SELECT count(DISTINCT relation.oid)::integer, count(attribute.attnum)::integer
  INTO actual_tables, actual_columns
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_attribute AS attribute
    ON attribute.attrelid = relation.oid
   AND attribute.attnum > 0
   AND NOT attribute.attisdropped
  WHERE namespace.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(DISTINCT index_relation.oid)::integer
  INTO actual_indexes
  FROM pg_catalog.pg_index AS index_row
  JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = index_row.indrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = table_relation.relnamespace
  JOIN pg_catalog.pg_class AS index_relation
    ON index_relation.oid = index_row.indexrelid
  WHERE namespace.nspname = 'public'
    AND table_relation.relkind IN ('r', 'p')
    AND table_relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(*)::integer
  INTO actual_policies
  FROM pg_catalog.pg_policy AS policy_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = policy_row.polrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public';

  SELECT count(*)::integer
  INTO actual_functions
  FROM pg_catalog.pg_proc AS function_row
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = function_row.pronamespace
  WHERE namespace.nspname = 'public'
    AND function_row.prokind = 'f'
    AND function_row.proname IN (
      'set_updated_at',
      'create_trainer_profile_for_auth_user',
      'delete_trainer_account',
      'create_default_user_role',
      'is_admin'
    );

  SELECT count(*)::integer
  INTO actual_triggers
  FROM pg_catalog.pg_trigger AS trigger_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = trigger_row.tgrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE NOT trigger_row.tgisinternal
    AND (
      namespace.nspname = 'public'
      OR (namespace.nspname = 'auth' AND relation.relname = 'users')
    )
    AND trigger_row.tgname IN (
      'set_trainer_profiles_updated_at',
      'set_clients_updated_at',
      'set_exercise_library_updated_at',
      'set_workout_templates_updated_at',
      'set_workout_template_exercises_updated_at',
      'set_workouts_updated_at',
      'set_workout_exercises_updated_at',
      'set_workout_exercise_sets_updated_at',
      'create_trainer_profile_on_auth_user',
      'set_user_roles_updated_at',
      'create_default_role_on_auth_user',
      'set_feedback_updated_at'
    );

  SELECT count(*)::integer
  INTO actual_constraints
  FROM pg_catalog.pg_constraint AS constraint_row
  JOIN pg_catalog.pg_class AS relation
    ON relation.oid = constraint_row.conrelid
  JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
      'trainer_profiles',
      'clients',
      'exercise_library',
      'workout_templates',
      'workout_template_exercises',
      'workouts',
      'workout_exercises',
      'workout_exercise_sets',
      'client_measurements',
      'trainer_hidden_exercises',
      'user_roles',
      'feedback'
    );

  SELECT count(*)::integer
  INTO actual_system_exercises
  FROM public.exercise_library
  WHERE trainer_id IS NULL AND is_custom = false;

  SELECT count(*)::integer
  INTO actual_templates
  FROM public.workout_templates
  WHERE trainer_id IS NULL AND is_global = true;

  SELECT count(*)::integer
  INTO actual_template_children
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  WHERE template.trainer_id IS NULL AND template.is_global = true;

  IF actual_tables <> 12
     OR actual_columns <> 128
     OR actual_indexes <> 36
     OR actual_policies <> 18
     OR actual_functions <> 5
     OR actual_triggers <> 12
     OR actual_constraints <> 39
     OR actual_system_exercises <> 293
     OR actual_templates <> 7
     OR actual_template_children <> 24
     OR (SELECT count(*) FROM auth.users) <> 1
     OR (SELECT count(*) FROM public.trainer_profiles) <> 1
     OR (SELECT count(*) FROM public.exercise_library) <> 294
     OR (SELECT count(*) FROM public.user_roles) <> 1
     OR (SELECT count(*)
         FROM public.user_roles AS user_role
         JOIN auth.users AS auth_user ON auth_user.id = user_role.user_id
         WHERE user_role.role = 'user') <> 1
     OR EXISTS (SELECT 1 FROM public.clients)
     OR EXISTS (SELECT 1 FROM public.workouts)
     OR EXISTS (SELECT 1 FROM public.workout_exercises)
     OR EXISTS (SELECT 1 FROM public.workout_exercise_sets)
     OR EXISTS (SELECT 1 FROM public.client_measurements)
     OR EXISTS (SELECT 1 FROM public.trainer_hidden_exercises)
     OR EXISTS (SELECT 1 FROM public.feedback)
     OR (SELECT count(*) FROM public.exercise_library
         WHERE id = 'dad30000-0000-4000-8000-000000000001'::uuid
           AND trainer_id IS NOT NULL
           AND is_custom = true
           AND is_archived = false
           AND lower(btrim(name)) = lower(btrim('Приседания в Смите'))) <> 1
     OR (SELECT count(*) FROM public.exercise_library
         WHERE lower(btrim(name)) = lower(btrim('Приседания в Смите'))) <> 1
     OR EXISTS (
       SELECT 1
       FROM public.exercise_library
       WHERE id = '33333333-3333-4333-8333-000000000072'::uuid
     ) THEN
    RAISE EXCEPTION
      'Last-five postflight mismatch: tables %, columns %, indexes %, policies %, functions %, triggers %, constraints %, system exercises %, templates %, children %',
      actual_tables,
      actual_columns,
      actual_indexes,
      actual_policies,
      actual_functions,
      actual_triggers,
      actual_constraints,
      actual_system_exercises,
      actual_templates,
      actual_template_children;
  END IF;
END
$hosted_last5_postflight$;

COMMIT;

SELECT
  'hosted_baseline_20260812120000_empty_ledger'::text AS check_name,
  to_regclass('supabase_migrations.schema_migrations')::text AS ledger_relation,
  (SELECT count(*) FROM auth.users) AS auth_users,
  (SELECT count(*) FROM public.exercise_library
   WHERE trainer_id IS NULL AND is_custom = false) AS system_exercises,
  (SELECT count(*) FROM public.exercise_library
   WHERE id = '33333333-3333-4333-8333-000000000072'::uuid) AS system_smith_rows,
  (SELECT count(*) FROM public.exercise_library
   WHERE id = 'dad30000-0000-4000-8000-000000000001'::uuid
     AND trainer_id IS NOT NULL AND is_custom = true) AS synthetic_smith_rows,
  (SELECT count(*) FROM public.workout_templates
   WHERE trainer_id IS NULL AND is_global = true) AS global_templates,
  (SELECT count(*)
   FROM public.workout_template_exercises AS template_exercise
   JOIN public.workout_templates AS template
     ON template.id = template_exercise.template_id
   WHERE template.trainer_id IS NULL AND template.is_global = true) AS template_children;
`;

const candidatePreflight = lastPreflight
  .replaceAll('hosted_last5', 'hosted_candidate24_29')
  .replaceAll('last-five', 'candidate 24-29')
  .replaceAll('Last-five', 'Candidate 24-29');

const candidatePolicyPostflight = `
DO $hosted_candidate29_policy_postflight$
DECLARE
  actual_target_policy_count integer;
  invalid_template_exercise_reference_count bigint;
BEGIN
  SELECT count(*)::integer
  INTO actual_target_policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND policy.tablename IN (
      'exercise_library',
      'workout_templates',
      'workout_template_exercises'
    );

  IF actual_target_policy_count <> 12 THEN
    RAISE EXCEPTION
      'Candidate 29 postflight mismatch: expected 12 target policies, found %',
      actual_target_policy_count;
  END IF;

  IF EXISTS (
    SELECT
      policy.tablename::text,
      policy.policyname::text,
      policy.cmd::text
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'exercise_library',
        'workout_templates',
        'workout_template_exercises'
      )
    EXCEPT
    SELECT expected.tablename, expected.policyname, expected.cmd
    FROM (VALUES
      ('exercise_library', 'Authenticated users read own custom and system exercises', 'SELECT'),
      ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
      ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
      ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
      ('workout_templates', 'Authenticated users read own and system templates', 'SELECT'),
      ('workout_templates', 'Trainers create own private templates', 'INSERT'),
      ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
      ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
      ('workout_template_exercises', 'Template exercises follow canonical template visibility', 'SELECT'),
      ('workout_template_exercises', 'Trainers create exercises in own private templates', 'INSERT'),
      ('workout_template_exercises', 'Trainers update exercises in own private templates', 'UPDATE'),
      ('workout_template_exercises', 'Trainers delete exercises from own private templates', 'DELETE')
    ) AS expected(tablename, policyname, cmd)
  ) OR EXISTS (
    SELECT expected.tablename, expected.policyname, expected.cmd
    FROM (VALUES
      ('exercise_library', 'Authenticated users read own custom and system exercises', 'SELECT'),
      ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
      ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
      ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
      ('workout_templates', 'Authenticated users read own and system templates', 'SELECT'),
      ('workout_templates', 'Trainers create own private templates', 'INSERT'),
      ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
      ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
      ('workout_template_exercises', 'Template exercises follow canonical template visibility', 'SELECT'),
      ('workout_template_exercises', 'Trainers create exercises in own private templates', 'INSERT'),
      ('workout_template_exercises', 'Trainers update exercises in own private templates', 'UPDATE'),
      ('workout_template_exercises', 'Trainers delete exercises from own private templates', 'DELETE')
    ) AS expected(tablename, policyname, cmd)
    EXCEPT
    SELECT
      policy.tablename::text,
      policy.policyname::text,
      policy.cmd::text
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'exercise_library',
        'workout_templates',
        'workout_template_exercises'
      )
  ) THEN
    RAISE EXCEPTION 'Candidate 29 postflight mismatch: canonical policy matrix differs';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'exercise_library',
        'workout_templates',
        'workout_template_exercises'
      )
      AND (
        policy.permissive <> 'PERMISSIVE'
        OR cardinality(policy.roles) <> 1
        OR NOT ('authenticated'::name = ANY(policy.roles))
      )
  ) THEN
    RAISE EXCEPTION
      'Candidate 29 postflight mismatch: target policies must be permissive and authenticated-only';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN (
        'exercise_library',
        'workout_templates',
        'workout_template_exercises'
      )
      AND NOT relation.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Candidate 29 postflight mismatch: target RLS is not enabled';
  END IF;

  SELECT count(*)
  INTO invalid_template_exercise_reference_count
  FROM public.workout_template_exercises AS template_exercise
  JOIN public.workout_templates AS template
    ON template.id = template_exercise.template_id
  JOIN public.exercise_library AS exercise
    ON exercise.id = template_exercise.exercise_id
  WHERE NOT (
    (
      template.trainer_id IS NULL
      AND template.is_global = true
      AND exercise.trainer_id IS NULL
      AND exercise.is_custom = false
    )
    OR (
      template.trainer_id IS NOT NULL
      AND template.is_global = false
      AND lower(btrim(template.category)) <> 'global'
      AND (
        (
          exercise.trainer_id = template.trainer_id
          AND exercise.is_custom = true
        )
        OR (
          exercise.trainer_id IS NULL
          AND exercise.is_custom = false
        )
      )
    )
  );

  IF invalid_template_exercise_reference_count <> 0 THEN
    RAISE EXCEPTION
      'Candidate 29 postflight mismatch: invalid WTE references %',
      invalid_template_exercise_reference_count;
  END IF;
END
$hosted_candidate29_policy_postflight$;
`;

const candidatePostflight = lastPostflight
  .replaceAll('hosted_last5', 'hosted_candidate24_29')
  .replaceAll('Last-five', 'Candidate 24-29')
  .replace('actual_policies <> 18', 'actual_policies <> 24')
  .replace(
    '\nCOMMIT;\n\nSELECT\n',
    `\n${candidatePolicyPostflight}\nCOMMIT;\n\nSELECT\n`,
  )
  .replace(
    "'hosted_baseline_20260812120000_empty_ledger'::text AS check_name,",
    "'hosted_candidate_20260813120000_empty_ledger'::text AS check_name,\n" +
      `  '${manifest.pending_migration.sha256}'::text AS candidate_sha256,`,
  )
  .replace(
    '   WHERE template.trainer_id IS NULL AND template.is_global = true) AS template_children;',
    `   WHERE template.trainer_id IS NULL AND template.is_global = true) AS template_children,\n` +
      `  (SELECT count(*) FROM pg_catalog.pg_policies\n` +
      `   WHERE schemaname = 'public') AS public_policy_count,\n` +
      `  (SELECT count(*) FROM pg_catalog.pg_policies\n` +
      `   WHERE schemaname = 'public'\n` +
      `     AND tablename IN (\n` +
      `       'exercise_library',\n` +
      `       'workout_templates',\n` +
      `       'workout_template_exercises'\n` +
      `     )) AS target_policy_count,\n` +
      `  0::bigint AS invalid_wte_reference_count;`,
  );

assert(candidatePostflight.includes('actual_policies <> 24'));
assert(candidatePostflight.includes(candidatePolicyPostflight.trim()));
assert(candidatePostflight.includes(manifest.pending_migration.sha256));

const firstBundle = `${commonHeader(
  'CoachFlow hosted disposable baseline bundle: migrations 01-23',
  migrations[0].version,
  migrations[22].version,
)}${firstPreflight}\n${renderSections(migrations.slice(0, 23))}\n${firstPostflight}`;

const lastBundle = `${commonHeader(
  'CoachFlow hosted disposable baseline bundle: migrations 24-28',
  migrations[23].version,
  migrations[27].version,
)}${lastPreflight}\n${renderSections(migrations.slice(23, 28))}\n${lastPostflight}`;

const candidateBundle = `${commonHeader(
  'CoachFlow hosted disposable candidate bundle: migrations 24-29',
  migrations[23].version,
  migrations[28].version,
  true,
)}${candidatePreflight}\n${renderSections(migrations.slice(23, 29))}\n${candidatePostflight}`;

const outputs = [
  [firstBundlePath, firstBundle],
  [lastBundlePath, lastBundle],
  [candidateBundlePath, candidateBundle],
];

if (checkOnly) {
  for (const [path, expected] of outputs) {
    assert(existsSync(path), `Generated rehearsal bundle is missing: ${path}`);
    assert.equal(
      readFileSync(path, 'utf8'),
      expected,
      `Generated rehearsal bundle is stale: ${path}`,
    );
  }
  console.log('Hosted rehearsal bundles are current: migrations 01-23, 24-28 and candidate 24-29.');
  process.exit(0);
}

for (const [path, contents] of outputs) {
  const temporaryPath = `${path}.tmp`;
  try {
    writeFileSync(temporaryPath, contents, 'utf8');
    renameSync(temporaryPath, path);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
}

console.log('Generated hosted rehearsal bundles: migrations 01-23, 24-28 and candidate 24-29.');
