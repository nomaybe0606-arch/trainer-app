import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadMigrations } from './lib/migrations.mjs';

const read = path => readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');
const migrationPath =
  'supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql';
const preflightPath = 'supabase/preflight/20260904120000_cross_reference_integrity.sql';
const postApplyPath = 'supabase/preflight/20260904120000_production_postapply.sql';
const testPath = 'supabase/tests/database/rls_workout_cross_references.test.sql';
const bundlePath = 'supabase/rehearsal/hosted_apply_30_candidate.sql';
const checkpointPath = 'supabase/rehearsal/hosted_candidate_30_checkpoints.sql';
const ledgerBundlePath =
  'supabase/rehearsal/hosted_apply_30_candidate_ledger_1_28_manual_29.sql';
const ledgerCheckpointPath =
  'supabase/rehearsal/hosted_candidate_30_ledger_1_28_checkpoints.sql';
const attestationPath =
  'supabase/attestation/PHASE_1C_MIGRATION_30_CANDIDATE_QUALIFICATION.md';

const migration = read(migrationPath).replace(/\n+$/g, '') + '\n';
const preflight = read(preflightPath);
const postApply = read(postApplyPath);
const test = read(testPath);
const bundle = read(bundlePath);
const checkpoints = read(checkpointPath);
const ledgerBundle = read(ledgerBundlePath);
const ledgerCheckpoints = read(ledgerCheckpointPath);
const attestation = read(attestationPath);
const migrations = loadMigrations();
const hash = createHash('sha256').update(migration, 'utf8').digest('hex');

assert.equal(migrations.length, 30, 'Phase 1C candidate must be migration 30');
assert.equal(migrations.at(-1).filename,
  '20260904120000_harden_workout_cross_reference_integrity.sql');
assert.equal((migration.match(/CREATE POLICY /g) ?? []).length, 12,
  'Candidate must create exactly twelve command-specific policies');
assert.equal((migration.match(/DROP POLICY IF EXISTS /g) ?? []).length, 3,
  'Candidate must replace exactly three broad policies');

[
  /similar_exercise_id/i,
  /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION/i,
  /CREATE\s+(?:CONSTRAINT\s+)?TRIGGER/i,
  /ALTER\s+TABLE[\s\S]*?(?:ADD|DROP)\s+CONSTRAINT/i,
  /^\s*(?:INSERT|UPDATE|DELETE)\s+(?:INTO|FROM)?\s*public\./im,
].forEach(pattern => assert.doesNotMatch(migration, pattern,
  `Candidate contains an out-of-scope construct: ${pattern}`));

assert.match(migration, /workouts\.template_id/);
assert.match(migration, /workout_exercises\.exercise_id/);
assert.match(migration, /original_exercise_id/);
assert.match(migration, /trainer_hidden_exercises\.exercise_id/);
assert.match(migration, /do not rewrite or delete data automatically/i);

assert.equal((preflight.match(/^SELECT /gm) ?? []).length, 1,
  'Standalone preflight must contain one top-level SELECT');
assert.equal((postApply.match(/^SELECT /gm) ?? []).length, 1,
  'Post-apply verification must contain one top-level SELECT');
assert.equal((preflight.match(/'0[1-7]_[a-z0-9_]+'/g) ?? []).length, 7,
  'Production preflight must expose seven named checkpoints');
assert.equal((postApply.match(/'0[1-6]_[a-z0-9_]+'/g) ?? []).length, 6,
  'Post-apply verification must expose six named checkpoints');
assert.match(preflight, /client_binding_enforced_by_candidate', false/);
assert.match(postApply, /similar_exercise_out_of_scope/);

const declaredPlan = Number(test.match(/SELECT plan\((\d+)\)/)?.[1]);
const assertionCount = (test.match(
  /^SELECT (?:is|ok|lives_ok|throws_ok|results_eq|set_eq)\(/gm,
) ?? []).length;
assert.equal(declaredPlan, assertionCount,
  'pgTAP plan must equal the static assertion count');
assert.equal(assertionCount, 56, 'Expected the reviewed 56-assertion matrix');
assert.match(test, /ROLLBACK;\s*$/);

assert(bundle.includes(`-- Candidate SHA-256: ${hash}`),
  'Disposable bundle hash header is stale');
assert(bundle.includes(migration), 'Disposable bundle does not embed the exact candidate');
assert.match(bundle, /hosted_candidate_20260904120000_empty_ledger/);
assert.equal((checkpoints.match(/'0[1-4]_[a-z0-9_]+'/g) ?? []).length, 4,
  'Disposable checkpoint file must expose four named checkpoints');
assert(ledgerBundle.includes(`-- Candidate SHA-256: ${hash}`),
  'Ledger-backed disposable bundle hash header is stale');
assert.equal(ledgerBundle.split(migration).length - 1, 1,
  'Ledger-backed disposable bundle must embed the exact candidate once');
assert.match(ledgerBundle,
  /hosted_candidate_20260904120000_ledger_1_28_manual_29/);
assert.match(ledgerBundle, /ledger is not exactly migrations 1-28/);
assert.match(ledgerBundle, /exact migration 29 policy matrix is absent/);
assert.doesNotMatch(ledgerBundle,
  /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+supabase_migrations\.schema_migrations/i,
  'Ledger-backed disposable bundle must not mutate the migration ledger');
assert.doesNotMatch(ledgerBundle,
  /CREATE POLICY "Authenticated users read own custom and system exercises"/,
  'Ledger-backed bundle must not reapply migration 29');
assert.doesNotMatch(ledgerBundle, /CREATE TABLE public\.trainer_profiles/i,
  'Ledger-backed bundle must not embed the initial migration');
assert.equal((ledgerCheckpoints.match(/'0[1-4]_[a-z0-9_]+'/g) ?? []).length, 4,
  'Ledger-backed checkpoint file must expose four named checkpoints');
assert.match(ledgerCheckpoints, /01_disposable_ledger_exact_1_to_28/);
assert.match(ledgerCheckpoints, /03_cross_reference_integrity/);
assert.match(ledgerCheckpoints, /04_fk_actions_unchanged/);
assert(attestation.includes(`Candidate SHA-256: \`${hash}\``),
  'Candidate attestation hash is stale');
assert.match(attestation, /TAP plan `1\.\.56`/);

console.log(`Phase 1C candidate static checks passed: SHA-256 ${hash}, ${assertionCount} TAP assertions.`);
