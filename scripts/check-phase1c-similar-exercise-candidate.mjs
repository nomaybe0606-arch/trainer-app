import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadMigrations } from './lib/migrations.mjs';

const paths = {
  migration: 'supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql',
  test: 'supabase/tests/database/rls_similar_exercise_integrity.test.sql',
  bundle: 'supabase/rehearsal/hosted_apply_31_similar_exercise_candidate.sql',
  preapply: 'supabase/rehearsal/hosted_candidate_31_preapply_checkpoints.sql',
  postapply: 'supabase/preflight/20260904130000_similar_exercise_postapply.sql',
  attestation: 'supabase/attestation/PHASE_1C_MIGRATION_31_CANDIDATE_AUTHORING.md',
};
const normalize = value => value.replace(/\r\n?/g, '\n');
const read = path => normalize(readFileSync(path, 'utf8'));
const sha256 = value => createHash('sha256').update(value, 'utf8').digest('hex');

const migration = read(paths.migration).replace(/\n+$/g, '') + '\n';
const test = read(paths.test);
const bundle = read(paths.bundle);
const preapply = read(paths.preapply);
const postapply = read(paths.postapply);
const attestation = read(paths.attestation);
const migrationHash = sha256(migration);
const migrations = loadMigrations();

assert.equal(migrations.length, 31, 'Migration 31 must be the only new migration');
assert.equal(migrations.at(-1).filename,
  '20260904130000_harden_similar_exercise_integrity.sql');
assert.equal((migration.match(/^CREATE FUNCTION /gm) ?? []).length, 1,
  'Candidate must create exactly one function');
assert.equal((migration.match(/^CREATE TRIGGER /gm) ?? []).length, 1,
  'Candidate must create exactly one trigger');
assert.match(migration,
  /BEFORE INSERT OR UPDATE OF id, trainer_id, is_custom, similar_exercise_id/);
assert.match(migration, /SECURITY DEFINER/);
assert.match(migration, /SET search_path = pg_catalog/);
assert.match(migration, /FOR SHARE/);
assert.equal((migration.match(/ERRCODE = '23514'/g) ?? []).length, 3,
  'Every validator rejection branch must use SQLSTATE 23514');
assert.equal(new Set(migration.match(
  /MESSAGE = 'Similar exercise relationship violates canonical target integrity'/g,
) ?? []).size, 1, 'Validator must use one generic error message');
assert.equal((migration.match(
  /MESSAGE = 'Similar exercise relationship violates canonical target integrity'/g,
) ?? []).length, 3, 'Every validator rejection must use the generic message');
for (const role of ['PUBLIC', 'anon', 'authenticated']) {
  assert.match(migration, new RegExp(
    `REVOKE EXECUTE ON FUNCTION public\\.validate_exercise_similarity_target\\(\\) FROM ${role}`,
  ));
}
assert.match(migration, /target\.is_custom = false/);
assert.doesNotMatch(migration,
  /target\.is_archived\s*=|target_is_archived\s*=|NEW\.is_archived/,
  'Archived canonical targets must remain valid');
assert.match(migration, /similar_exercise_id IS NULL[\s\S]*RETURN NEW/);
assert.match(migration, /referencing_source\.similar_exercise_id = OLD\.id/);
assert.match(migration, /LOCK TABLE public\.exercise_library IN SHARE ROW EXCLUSIVE MODE/);

for (const forbidden of [
  /^ALTER TABLE /m,
  /^CREATE POLICY /m,
  /^DROP POLICY /m,
  /^CREATE INDEX /m,
  /^DROP INDEX /m,
  /^GRANT /m,
  /supabase_migrations\.schema_migrations/i,
  /\b(?:INSERT INTO|UPDATE|DELETE FROM)\s+supabase_migrations/i,
]) {
  assert.doesNotMatch(migration, forbidden,
    `Candidate contains forbidden scope: ${forbidden}`);
}
assert.doesNotMatch(migration,
  /\b(?:INSERT INTO|DELETE FROM)\s+public\./i,
  'Candidate must not rewrite application data');
assert.doesNotMatch(migration, /\bUPDATE\s+public\./i,
  'Candidate must not rewrite application data');

const declaredPlan = Number(test.match(/SELECT plan\((\d+)\)/)?.[1]);
const assertionCount = (test.match(
  /^SELECT (?:is|ok|matches|lives_ok|throws_ok|results_eq)\(/gm,
) ?? []).length;
assert.equal(declaredPlan, assertionCount,
  'pgTAP plan must equal the static assertion count');
assert.equal(assertionCount, 44, 'Expected the reviewed 44-assertion suite');
assert.match(test, /ROLLBACK;\s*$/);
assert.match(test, /ON DELETE SET NULL behavior/);
assert.match(test, /Migration-29 WTE reference invariant/);
assert.match(test, /Migration-30 policy fingerprint/);
assert.equal((test.match(/'23514'/g) ?? []).length, 12,
  'Runtime suite must assert twelve domain-integrity denials');

assert(bundle.includes(`-- Candidate SHA-256: ${migrationHash}`),
  'Rehearsal bundle migration hash is stale');
assert.equal(bundle.split(migration).length - 1, 1,
  'Rehearsal bundle must embed the exact candidate once');
assert.match(bundle, /^BEGIN;/m);
assert.match(bundle, /^COMMIT;/m);
assert.doesNotMatch(bundle,
  /(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+supabase_migrations\.schema_migrations/i,
  'Rehearsal bundle must not mutate the migration ledger');
for (const priorVersion of ['20260813120000', '20260904120000']) {
  assert.doesNotMatch(bundle, new RegExp(`migrations/${priorVersion}`),
    'Rehearsal bundle must not embed earlier migrations');
}

assert.doesNotMatch(preapply, /supabase_migrations\.schema_migrations/i,
  'Preapply checkpoints must be factual and ledger-independent');
assert.doesNotMatch(postapply, /supabase_migrations\.schema_migrations/i,
  'Postapply verifier must be factual and ledger-independent');
assert.equal((preapply.match(/'0[1-3]_[a-z0-9_]+'/g) ?? []).length, 3,
  'Preapply file must expose three checkpoints');
assert.equal((postapply.match(/'0[1-6]_[a-z0-9_]+'/g) ?? []).length, 6,
  'Postapply verifier must expose six checkpoints');
assert.equal((postapply.match(/^SELECT\s/gm) ?? []).length, 1,
  'Postapply verifier must expose one final SELECT');
for (const forbidden of [
  /^\s*(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE)\b/gmi,
]) {
  assert.doesNotMatch(postapply, forbidden,
    'Postapply verifier must remain read-only');
}

for (const [path, content] of Object.entries({
  [paths.migration]: migration,
  [paths.test]: test,
  [paths.bundle]: bundle,
  [paths.postapply]: postapply,
})) {
  assert(attestation.includes(`\`${sha256(content)}\``),
    `Attestation is missing the current SHA-256 for ${path}`);
}

assert.equal(
  sha256(read('supabase/migrations/20260813120000_harden_global_content_rls.sql')),
  'c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d',
  'Migration 29 changed during migration-31 authoring',
);
assert.equal(
  sha256(read('supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql')),
  '5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91',
  'Migration 30 changed during migration-31 authoring',
);

console.log(
  `Migration 31 candidate static checks passed: SHA-256 ${migrationHash}, ` +
  `${assertionCount} TAP assertions.`,
);
