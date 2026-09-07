import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationRelative =
  'supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql';
const outputRelative = 'supabase/rehearsal/hosted_apply_30_candidate.sql';
const ledgerOutputRelative =
  'supabase/rehearsal/hosted_apply_30_candidate_ledger_1_28_manual_29.sql';
const checkpointRelative =
  'supabase/rehearsal/hosted_candidate_30_checkpoints.sql';
const ledgerCheckpointRelative =
  'supabase/rehearsal/hosted_candidate_30_ledger_1_28_checkpoints.sql';
const migration = readFileSync(resolve(root, migrationRelative), 'utf8')
  .replace(/\r\n?/g, '\n').replace(/\n+$/g, '') + '\n';
const hash = createHash('sha256').update(migration, 'utf8').digest('hex');

const header = `-- AUTO-GENERATED FILE. DO NOT EDIT.\n` +
  `-- Source: ${migrationRelative}\n` +
  `-- Generator: scripts/generate-phase1c-rehearsal-bundle.mjs\n` +
  `-- Candidate SHA-256: ${hash}\n` +
  `-- Disposable qualification only. Never run against production.\n\n`;

const guard = `BEGIN;

DO $phase1c_disposable_guard$
DECLARE
  actual_policy_count bigint;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NOT NULL THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: migration ledger must be physically absent';
  END IF;

  IF (SELECT count(*) FROM auth.users) <> 1 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: expected exactly one synthetic auth user';
  END IF;

  SELECT count(*)
  INTO actual_policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND (policy.tablename, policy.policyname, policy.cmd::text) IN (
      ('workouts', 'Workouts are owned by trainer', 'ALL'),
      ('workout_exercises', 'Workout exercises follow workout ownership', 'ALL'),
      ('trainer_hidden_exercises', 'Trainers manage own hidden exercises', 'ALL')
    )
    AND policy.permissive = 'PERMISSIVE'
    AND policy.roles = ARRAY['authenticated']::name[];

  IF actual_policy_count <> 3 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises')
  ) <> 3 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: expected exact post-migration-29 policy baseline';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'exercise_library', 'workout_templates', 'workout_template_exercises'
      )
  ) <> 12 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: migration 29 policy matrix is absent';
  END IF;
END
$phase1c_disposable_guard$;

`;

const expectedLedgerVersions = [
  '20260526000000', '20260526143855', '20260526145349',
  '20260526200005', '20260527214335', '20260606124401',
  '20260630120000', '20260630123000', '20260701090000',
  '20260704120000', '20260705130000', '20260705143000',
  '20260705160000', '20260706120000', '20260706121000',
  '20260707190000', '20260710160000', '20260713120000',
  '20260716120000', '20260716130000', '20260716131000',
  '20260718120000', '20260723120000', '20260729120000',
  '20260809120000', '20260809150000', '20260809170000',
  '20260812120000',
];
const expectedLedgerSql = expectedLedgerVersions
  .map(version => `      ('${version}'::text)`).join(',\n');

const ledgerGuard = `BEGIN;

DO $phase1c_disposable_ledger_guard$
DECLARE
  ledger_versions text[];
  migration_29_policy_count bigint;
  source_policy_count bigint;
BEGIN
  IF to_regclass('supabase_migrations.schema_migrations') IS NULL THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: migration ledger must exist';
  END IF;

  SELECT coalesce(
    array_agg(migration.version::text ORDER BY migration.version::text),
    ARRAY[]::text[]
  )
  INTO ledger_versions
  FROM supabase_migrations.schema_migrations AS migration;

  IF ledger_versions IS DISTINCT FROM ARRAY[
${expectedLedgerVersions.map(version => `    '${version}'`).join(',\n')}
  ]::text[] THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Phase 1C disposable guard failed: ledger is not exactly migrations 1-28',
      DETAIL = format('actual_versions=%s', ledger_versions);
  END IF;

  IF (SELECT count(*) FROM auth.users) <> 1 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: expected exactly one synthetic auth user';
  END IF;

  WITH expected(tablename, policyname, cmd) AS (
    VALUES
      ('exercise_library'::text,
       'Authenticated users read own custom and system exercises'::text,
       'SELECT'::text),
      ('exercise_library', 'Trainers create own custom exercises', 'INSERT'),
      ('exercise_library', 'Trainers update own custom exercises', 'UPDATE'),
      ('exercise_library', 'Trainers delete own custom exercises', 'DELETE'),
      ('workout_templates',
       'Authenticated users read own and system templates', 'SELECT'),
      ('workout_templates', 'Trainers create own private templates', 'INSERT'),
      ('workout_templates', 'Trainers update own private templates', 'UPDATE'),
      ('workout_templates', 'Trainers delete own private templates', 'DELETE'),
      ('workout_template_exercises',
       'Template exercises follow canonical template visibility', 'SELECT'),
      ('workout_template_exercises',
       'Trainers create exercises in own private templates', 'INSERT'),
      ('workout_template_exercises',
       'Trainers update exercises in own private templates', 'UPDATE'),
      ('workout_template_exercises',
       'Trainers delete exercises from own private templates', 'DELETE')
  ), actual AS (
    SELECT
      policy.tablename::text,
      policy.policyname::text,
      policy.cmd::text,
      policy.permissive,
      policy.roles
    FROM pg_catalog.pg_policies AS policy
    WHERE policy.schemaname = 'public'
      AND policy.tablename IN (
        'exercise_library', 'workout_templates', 'workout_template_exercises'
      )
  )
  SELECT count(*)
  INTO migration_29_policy_count
  FROM actual
  JOIN expected USING (tablename, policyname, cmd)
  WHERE actual.permissive = 'PERMISSIVE'
    AND actual.roles = ARRAY['authenticated']::name[];

  IF migration_29_policy_count <> 12 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'exercise_library', 'workout_templates', 'workout_template_exercises'
      )
  ) <> 12 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: exact migration 29 policy matrix is absent';
  END IF;

  SELECT count(*)
  INTO source_policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND (policy.tablename, policy.policyname, policy.cmd::text) IN (
      ('workouts', 'Workouts are owned by trainer', 'ALL'),
      ('workout_exercises', 'Workout exercises follow workout ownership', 'ALL'),
      ('trainer_hidden_exercises', 'Trainers manage own hidden exercises', 'ALL')
    )
    AND policy.permissive = 'PERMISSIVE'
    AND policy.roles = ARRAY['authenticated']::name[];

  IF source_policy_count <> 3 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises')
  ) <> 3 THEN
    RAISE EXCEPTION
      'Phase 1C disposable guard failed: exact pre-migration-30 policy matrix is absent';
  END IF;
END
$phase1c_disposable_ledger_guard$;

`;

const verification = `
DO $phase1c_disposable_verify$
DECLARE
  policy_count bigint;
  invalid_reference_count bigint;
BEGIN
  SELECT count(*)
  INTO policy_count
  FROM pg_catalog.pg_policies AS policy
  WHERE policy.schemaname = 'public'
    AND (policy.tablename, policy.policyname, policy.cmd::text) IN (
      ('workouts', 'Trainers read own workouts', 'SELECT'),
      ('workouts', 'Trainers create own workouts', 'INSERT'),
      ('workouts', 'Trainers update own workouts', 'UPDATE'),
      ('workouts', 'Trainers delete own workouts', 'DELETE'),
      ('workout_exercises', 'Trainers read exercises in own workouts', 'SELECT'),
      ('workout_exercises', 'Trainers create exercises in own workouts', 'INSERT'),
      ('workout_exercises', 'Trainers update exercises in own workouts', 'UPDATE'),
      ('workout_exercises', 'Trainers delete exercises from own workouts', 'DELETE'),
      ('trainer_hidden_exercises', 'Trainers read own hidden exercises', 'SELECT'),
      ('trainer_hidden_exercises', 'Trainers hide permitted exercises', 'INSERT'),
      ('trainer_hidden_exercises', 'Trainers update own hidden exercises', 'UPDATE'),
      ('trainer_hidden_exercises', 'Trainers unhide own exercises', 'DELETE')
    )
    AND policy.permissive = 'PERMISSIVE'
    AND policy.roles = ARRAY['authenticated']::name[];

  IF policy_count <> 12 OR (
    SELECT count(*)
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises')
  ) <> 12 THEN
    RAISE EXCEPTION
      'Phase 1C disposable verification failed: policy matrix mismatch';
  END IF;

  WITH invalid_reference AS (
    SELECT workout.id::text AS item
    FROM public.workouts AS workout
    WHERE workout.template_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.workout_templates AS template
        WHERE template.id = workout.template_id
          AND (
            (template.trainer_id = workout.trainer_id
              AND NOT template.is_global
              AND lower(btrim(template.category)) <> 'global')
            OR (template.trainer_id IS NULL AND template.is_global)
          )
      )
    UNION ALL
    SELECT workout_exercise.id::text
    FROM public.workout_exercises AS workout_exercise
    WHERE NOT EXISTS (
      SELECT 1
      FROM public.workouts AS workout
      JOIN public.exercise_library AS exercise
        ON exercise.id = workout_exercise.exercise_id
      WHERE workout.id = workout_exercise.workout_id
        AND (
          (exercise.trainer_id = workout.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
        )
    )
    UNION ALL
    SELECT workout_exercise.id::text
    FROM public.workout_exercises AS workout_exercise
    WHERE workout_exercise.original_exercise_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.workouts AS workout
        JOIN public.exercise_library AS exercise
          ON exercise.id = workout_exercise.original_exercise_id
        WHERE workout.id = workout_exercise.workout_id
          AND (
            (exercise.trainer_id = workout.trainer_id AND exercise.is_custom)
            OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
          )
      )
    UNION ALL
    SELECT hidden.trainer_id::text || '/' || hidden.exercise_id::text
    FROM public.trainer_hidden_exercises AS hidden
    WHERE NOT EXISTS (
      SELECT 1 FROM public.exercise_library AS exercise
      WHERE exercise.id = hidden.exercise_id
        AND (
          (exercise.trainer_id = hidden.trainer_id AND exercise.is_custom)
          OR (exercise.trainer_id IS NULL AND NOT exercise.is_custom)
        )
    )
  )
  SELECT count(*) INTO invalid_reference_count FROM invalid_reference;

  IF invalid_reference_count <> 0 THEN
    RAISE EXCEPTION
      'Phase 1C disposable verification failed: % invalid references',
      invalid_reference_count;
  END IF;
END
$phase1c_disposable_verify$;

COMMIT;

SELECT
  'hosted_candidate_20260904120000_empty_ledger'::text AS check_name,
  '${hash}'::text AS candidate_sha256,
  to_regclass('supabase_migrations.schema_migrations')::text AS ledger_relation,
  (SELECT count(*) FROM auth.users)::bigint AS auth_users,
  (SELECT count(*) FROM pg_catalog.pg_policies WHERE schemaname = 'public')::bigint
    AS public_policy_count,
  (SELECT count(*) FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('workouts', 'workout_exercises', 'trainer_hidden_exercises'))::bigint
    AS target_policy_count;
`;

const ledgerPostcondition = `
DO $phase1c_disposable_ledger_verify$
DECLARE
  actual_versions text[];
BEGIN
  SELECT coalesce(
    array_agg(migration.version::text ORDER BY migration.version::text),
    ARRAY[]::text[]
  )
  INTO actual_versions
  FROM supabase_migrations.schema_migrations AS migration;

  IF actual_versions IS DISTINCT FROM ARRAY[
${expectedLedgerVersions.map(version => `    '${version}'`).join(',\n')}
  ]::text[] THEN
    RAISE EXCEPTION USING
      MESSAGE = 'Phase 1C disposable verification failed: ledger changed',
      DETAIL = format('actual_versions=%s', actual_versions);
  END IF;
END
$phase1c_disposable_ledger_verify$;
`;

const ledgerVerification = verification
  .replace('\nCOMMIT;\n', `${ledgerPostcondition}\nCOMMIT;\n`)
  .replace(
    'hosted_candidate_20260904120000_empty_ledger',
    'hosted_candidate_20260904120000_ledger_1_28_manual_29',
  )
  .replace(
    "  to_regclass('supabase_migrations.schema_migrations')::text AS ledger_relation,",
    `  (SELECT count(*) FROM supabase_migrations.schema_migrations)::bigint AS ledger_count,\n` +
    `  (SELECT min(version::text) FROM supabase_migrations.schema_migrations) AS first_version,\n` +
    `  (SELECT max(version::text) FROM supabase_migrations.schema_migrations) AS last_version,\n` +
    `  (SELECT count(*) FROM supabase_migrations.schema_migrations\n` +
    `    WHERE version::text = '20260813120000')::bigint AS migration_29_ledger_count,\n` +
    `  (SELECT count(*) FROM supabase_migrations.schema_migrations\n` +
    `    WHERE version::text = '20260904120000')::bigint AS migration_30_ledger_count,`,
  );

if (ledgerVerification === verification) {
  throw new Error('Failed to specialize ledger-backed verification output.');
}

writeFileSync(resolve(root, outputRelative), header + guard + migration + verification, 'utf8');
console.log(`Generated ${outputRelative} (${hash}).`);

const ledgerHeader = header.replace(
  '-- Disposable qualification only. Never run against production.',
  '-- Disposable ledger-1-28/manual-29 qualification only. Never run against production.',
);
writeFileSync(
  resolve(root, ledgerOutputRelative),
  ledgerHeader + ledgerGuard + migration + ledgerVerification,
  'utf8',
);
console.log(`Generated ${ledgerOutputRelative} (${hash}).`);

const checkpoint = readFileSync(resolve(root, checkpointRelative), 'utf8')
  .replace(/\r\n?/g, '\n');
const oldLedgerCheckpoint = `  SELECT
    1 AS checkpoint_order,
    '01_disposable_ledger_absent'::text AS checkpoint,
    (to_regclass('supabase_migrations.schema_migrations') IS NULL) AS passed,
    jsonb_build_object(
      'ledger_relation', to_regclass('supabase_migrations.schema_migrations')::text,
      'expected', 'physically absent in this SQL Editor qualification workflow'
    ) AS details
`;
const newLedgerCheckpoint = `  SELECT
    1 AS checkpoint_order,
    '01_disposable_ledger_exact_1_to_28'::text AS checkpoint,
    to_regclass('supabase_migrations.schema_migrations') IS NOT NULL
      AND (SELECT count(*) FROM supabase_migrations.schema_migrations) = 28
      AND (SELECT min(version::text) FROM supabase_migrations.schema_migrations)
        = '20260526000000'
      AND (SELECT max(version::text) FROM supabase_migrations.schema_migrations)
        = '20260812120000'
      AND NOT EXISTS (
        WITH expected(version) AS (
          VALUES
${expectedLedgerSql}
        ), actual AS (
          SELECT version::text AS version
          FROM supabase_migrations.schema_migrations
        )
        (SELECT version FROM actual EXCEPT SELECT version FROM expected)
        UNION ALL
        (SELECT version FROM expected EXCEPT SELECT version FROM actual)
      ) AS passed,
    jsonb_build_object(
      'ledger_count', (SELECT count(*) FROM supabase_migrations.schema_migrations),
      'first_version', (SELECT min(version::text) FROM supabase_migrations.schema_migrations),
      'last_version', (SELECT max(version::text) FROM supabase_migrations.schema_migrations),
      'migration_29_ledger_count', (SELECT count(*)
        FROM supabase_migrations.schema_migrations
        WHERE version::text = '20260813120000'),
      'migration_30_ledger_count', (SELECT count(*)
        FROM supabase_migrations.schema_migrations
        WHERE version::text = '20260904120000'),
      'expected', 'exact migrations 1-28; factual migration 29 is intentionally ledger-absent'
    ) AS details
`;

if (!checkpoint.includes(oldLedgerCheckpoint)) {
  throw new Error('Hosted checkpoint ledger block changed; refusing generated replacement.');
}

const ledgerCheckpoint = checkpoint
  .replace(
    '/* Read-only checkpoints for the hosted disposable migration-30 candidate. */',
    '/* Read-only checkpoints for ledger-1-28/manual-29 disposable migration 30. */',
  )
  .replace(oldLedgerCheckpoint, newLedgerCheckpoint);
writeFileSync(resolve(root, ledgerCheckpointRelative), ledgerCheckpoint, 'utf8');
console.log(`Generated ${ledgerCheckpointRelative}.`);
