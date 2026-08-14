import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadMigrations, migrationsDirectory } from './lib/migrations.mjs';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const manifestPath = resolve(
  repositoryRoot,
  'supabase/attestation/remote_baseline_20260812120000.json',
);
const procedurePath = resolve(
  repositoryRoot,
  'supabase/attestation/MIGRATION_LEDGER_RECOVERY.md',
);

const sha256 = value => createHash('sha256').update(value).digest('hex');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const procedure = readFileSync(procedurePath, 'utf8');
const packageJson = JSON.parse(readFileSync(resolve(repositoryRoot, 'package.json'), 'utf8'));
const migrations = loadMigrations();

assert.equal(manifest.manifest_schema, 'coachflow.remote-baseline/v1');
assert.equal(manifest.manifest_version, 1);
assert.equal(manifest.status, 'accepted');
assert.equal(manifest.acceptance_scope.baseline_version, '20260812120000');
assert.equal(manifest.observed_remote_ledger.state, 'empty');
assert.equal(manifest.observed_remote_ledger.applied_version_count, 0);
assert.deepEqual(manifest.observed_remote_ledger.versions, []);
assert.equal(manifest.recovery_target.metadata_only, true);
assert.equal(manifest.recovery_target.sql_replay_allowed, false);
assert.equal(manifest.recovery_target.applied_version_count, 28);
assert.equal(manifest.recovery_target.highest_applied_version, '20260812120000');
assert.equal(manifest.recovery_target.only_pending_version, '20260813120000');
assert.equal(manifest.recovery_tooling.supabase_cli_version, '2.114.0');
assert.equal(packageJson.devDependencies.supabase, '2.114.0');

assert.equal(manifest.migrations.length, 28, 'Baseline must contain exactly 28 migrations');
assert.equal(migrations.length, 29, 'Canonical catalog must contain exactly 28 baseline migrations and one pending migration');

const allowedClassifications = new Set(['A', 'P', 'U', 'A*']);
const versions = new Set();
const classificationCounts = { A: 0, P: 0, U: 0, 'A*': 0 };

manifest.migrations.forEach((entry, index) => {
  const canonical = migrations[index];
  assert.equal(entry.ordinal, index + 1, `Unexpected ordinal for ${entry.filename}`);
  assert.match(entry.version, /^\d{14}$/);
  assert.equal(entry.version, canonical.version, `Version drift at baseline ordinal ${index + 1}`);
  assert.equal(entry.filename, canonical.filename, `Filename drift for ${entry.version}`);
  assert.equal(entry.filename.startsWith(`${entry.version}_`), true);
  assert.match(entry.sha256, /^[a-f0-9]{64}$/);
  assert.equal(versions.has(entry.version), false, `Duplicate baseline version ${entry.version}`);
  versions.add(entry.version);

  assert.equal(
    sha256(readFileSync(resolve(migrationsDirectory, entry.filename))),
    entry.sha256,
    `SHA-256 mismatch for accepted migration ${entry.filename}`,
  );

  assert.equal(
    allowedClassifications.has(entry.classification),
    true,
    `Invalid classification for ${entry.filename}`,
  );
  classificationCounts[entry.classification] += 1;
  assert.equal(typeof entry.evidence_summary, 'string');
  assert(entry.evidence_summary.length > 0, `Missing evidence summary for ${entry.filename}`);
  assert(
    procedure.includes(`migration repair ${entry.version} --status applied --linked`),
    `Production recovery sequence is missing explicit version ${entry.version}`,
  );
});

assert.deepEqual(classificationCounts, manifest.validation_invariants.classification_counts);
assert.equal(manifest.migrations.length, manifest.validation_invariants.migration_count);
assert.equal(versions.size, manifest.validation_invariants.unique_version_count);
assert.equal(manifest.migrations[0].version, manifest.validation_invariants.first_version);
assert.equal(
  manifest.migrations.at(-1).version,
  manifest.validation_invariants.last_applied_version,
);
assert.equal(manifest.validation_invariants.versions_strictly_ascending, true);
assert.equal(manifest.validation_invariants.filename_must_start_with_version, true);
assert.equal(manifest.validation_invariants.baseline_equals_highest_applied, true);
assert.deepEqual(
  manifest.migrations.map(entry => entry.version),
  [...manifest.migrations.map(entry => entry.version)].sort(),
  'Baseline migration versions must be strictly ascending',
);

const migrationDigestInput = manifest.migrations
  .map(entry => `${entry.version} ${entry.sha256} ${entry.filename}\n`)
  .join('');
assert.equal(
  sha256(migrationDigestInput),
  manifest.validation_invariants.canonical_migration_digest,
  'Accepted migration manifest digest does not match',
);

const classificationDigestInput = manifest.migrations
  .map(entry => `${entry.version} ${entry.classification}\n`)
  .join('');
assert.equal(
  sha256(classificationDigestInput),
  manifest.validation_invariants.classification_digest,
  'Accepted per-version classification mapping does not match',
);

const pending = manifest.pending_migration;
const canonicalPending = migrations[manifest.migrations.length];
assert.equal(pending.expected_status, 'pending');
assert.equal(pending.version, manifest.recovery_target.only_pending_version);
assert.equal(canonicalPending.version, pending.version, 'Pending migration must immediately follow the baseline');
assert.equal(canonicalPending.filename, pending.filename);
assert.equal(
  procedure.includes(`migration repair ${pending.version} --status applied --linked`),
  false,
  'Pending hardening migration must never appear as an applied repair command',
);
assert.deepEqual(
  migrations.slice(manifest.migrations.length).map(migration => migration.version),
  ['20260813120000'],
  '20260813120000 must be the only local migration after the accepted baseline',
);
assert.equal(
  sha256(readFileSync(resolve(migrationsDirectory, pending.filename))),
  pending.sha256,
  `SHA-256 mismatch for pending migration ${pending.filename}`,
);

for (const query of Object.values(manifest.attestation_queries)) {
  const queryPath = resolve(repositoryRoot, query.path);
  assert.equal(
    sha256(readFileSync(queryPath)),
    query.sha256,
    `Attestation query changed after baseline acceptance: ${query.path}`,
  );
}

const snapshotPath = resolve(repositoryRoot, manifest.recovery_verification.snapshot_query_path);
assert.equal(
  sha256(readFileSync(snapshotPath)),
  manifest.recovery_verification.snapshot_query_sha256,
  'Migration-ledger recovery snapshot changed after baseline acceptance',
);
assert.equal(manifest.recovery_verification.only_expected_changed_section, '01_migration_ledger');

assert.match(manifest.remote_identity.project_ref_sha256, /^[a-f0-9]{64}$/);
assert.equal('project_ref' in manifest.remote_identity, false, 'Clear production project ref must not be committed');
for (const evidence of manifest.attestation_evidence) {
  assert.match(evidence.sha256, /^[a-f0-9]{64}$/);
  assert(Number.isInteger(evidence.bytes) && evidence.bytes > 0);
}

const smithException = manifest.accepted_exceptions.find(
  exception => exception.id === 'smith-squat-system-seed-collision',
);
assert(smithException, 'Accepted Smith seed exception is missing');
assert.equal(smithException.expected_system_row.id, '33333333-3333-4333-8333-000000000072');
assert.equal(smithException.expected_system_row.name, 'Приседания в Смите');
assert.match(smithException.blocking_custom_row.id_sha256, /^[a-f0-9]{64}$/);
assert.equal('id' in smithException.blocking_custom_row, false, 'Clear trainer-owned row ID must not be committed');
assert.equal(smithException.blocking_custom_row.trainer_owned, true);
assert.equal(smithException.blocking_custom_row.is_custom, true);
assert.equal(smithException.accepted_effect.system_exercise_pool_count, 293);
assert(smithException.prohibitions.some(rule => /automatically update/i.test(rule)));
assert(smithException.prohibitions.some(rule => /automatically delete/i.test(rule)));

console.log(
  'Accepted remote baseline manifest passed:',
  `${manifest.migrations.length} immutable migration hashes,`,
  `classifications A=${classificationCounts.A}, P=${classificationCounts.P}, U=${classificationCounts.U}, A*=${classificationCounts['A*']},`,
  `pending=${pending.version}.`,
);
