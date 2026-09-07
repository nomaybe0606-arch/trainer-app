import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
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
const hostedProcedurePath = resolve(
  repositoryRoot,
  'supabase/attestation/HOSTED_DISPOSABLE_LEDGER_REHEARSAL.md',
);
const hostedFixturePath = resolve(
  repositoryRoot,
  'supabase/rehearsal/hosted_smith_collision_fixture.sql',
);
const hostedAttestationPath = resolve(
  repositoryRoot,
  'supabase/attestation/REMOTE_LEDGER_RECOVERY_ATTESTATION_20260822.md',
);
const phase1bPlanPath = resolve(
  repositoryRoot,
  'supabase/attestation/PHASE_1B_HARDENING_PLAN.md',
);
const candidateBundlePath = resolve(
  repositoryRoot,
  'supabase/rehearsal/hosted_apply_24_29_candidate.sql',
);
const candidateCheckpointsPath = resolve(
  repositoryRoot,
  'supabase/rehearsal/hosted_candidate_29_checkpoints.sql',
);
const productionPreflightSummaryPath = resolve(
  repositoryRoot,
  'supabase/preflight/20260813120000_production_summary.sql',
);
const candidateProcedurePath = resolve(
  repositoryRoot,
  'supabase/attestation/HOSTED_DISPOSABLE_MIGRATION_29_CANDIDATE_QUALIFICATION.md',
);
const hostedEvidenceRoot = resolve(
  repositoryRoot,
  'supabase/attestation/evidence/hosted_disposable_20260822',
);

const sha256 = value => createHash('sha256').update(value).digest('hex');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const procedure = readFileSync(procedurePath, 'utf8');
const hostedProcedure = readFileSync(hostedProcedurePath, 'utf8');
const hostedFixture = readFileSync(hostedFixturePath, 'utf8');
const hostedAttestation = readFileSync(hostedAttestationPath, 'utf8');
const phase1bPlan = readFileSync(phase1bPlanPath, 'utf8');
const candidateBundle = readFileSync(candidateBundlePath, 'utf8');
const candidateCheckpoints = readFileSync(candidateCheckpointsPath, 'utf8');
const productionPreflightSummary = readFileSync(productionPreflightSummaryPath, 'utf8');
const candidateProcedure = readFileSync(candidateProcedurePath, 'utf8');
const packageJson = JSON.parse(readFileSync(resolve(repositoryRoot, 'package.json'), 'utf8'));
const migrations = loadMigrations();

const parseCsv = text => {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n') {
      row.push(field.replace(/\r$/, ''));
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += character;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ''));
    rows.push(row);
  }
  assert.equal(quoted, false, 'CSV contains an unterminated quoted field');
  const [headers, ...values] = rows.filter(candidate => candidate.some(Boolean));
  return values.map(value => Object.fromEntries(headers.map((header, index) => [header, value[index]])));
};

const parseMigrationMatrix = text => {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const clean = line.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
    const columns = clean.split(/[|│]/);
    if (columns.length < 2) continue;
    const normalize = value => value.trim().replace(/^`|`$/g, '').trim();
    const local = normalize(columns[0]);
    const remote = normalize(columns[1]);
    if (/^\d{14}$/.test(local) || /^\d{14}$/.test(remote)) rows.push({ local, remote });
  }
  return rows;
};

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

assert(hostedProcedure.includes('--db-url'));
assert(hostedProcedure.includes('--dry-run'));
assert(hostedProcedure.includes('--skip-vault'));
assert(hostedProcedure.includes('# Hosted disposable Migration Ledger Recovery rehearsal'));
assert.equal(
  /\b(?:insert\s+into|update|delete\s+from)\s+auth\.users\b/i.test(hostedFixture),
  false,
  'Hosted Smith fixture must never mutate auth.users directly',
);
assert.equal(
  hostedFixture.match(/00000000-0000-0000-0000-000000000000/g)?.length,
  1,
  'Hosted Smith fixture must expose exactly one user-UUID placeholder',
);
assert(hostedFixture.includes('Приседания в Смите'));
assert(hostedFixture.includes('dad30000-0000-4000-8000-000000000001'));
assert(hostedFixture.includes("to_regclass('supabase_migrations.schema_migrations') IS NOT NULL"));
assert(hostedFixture.includes('Fixture requires an absent migration ledger'));
assert.equal(
  /FROM\s+supabase_migrations\.schema_migrations\b/i.test(hostedFixture),
  false,
  'Hosted Smith fixture must support a physically absent migration ledger',
);

assert.equal(manifest.migrations.length, 28, 'Baseline must contain exactly 28 migrations');
assert(
  migrations.length >= 29,
  'Canonical catalog must retain the 28-migration baseline and migration 29',
);
assert.equal(
  hostedFixture.includes(manifest.recovery_target.only_pending_version),
  false,
  'Hosted Smith fixture must not depend on the pending hardening migration',
);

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
assert.equal(pending.qualification_status, 'revised_pending_repeat_rehearsal');
assert.equal(
  pending.supersedes_sha256,
  '2abd683cb04a52087579c0e9e24e361c96c7b38e4a55a2e66bfae1dbc740a3f4',
);
assert.match(pending.revision_reason, /workout_template_exercises\.exercise_id authorization fix/);
assert.equal(pending.version, manifest.recovery_target.only_pending_version);
assert.equal(canonicalPending.version, pending.version, 'Pending migration must immediately follow the baseline');
assert.equal(canonicalPending.filename, pending.filename);
assert.equal(
  procedure.includes(`migration repair ${pending.version} --status applied --linked`),
  false,
  'Pending hardening migration must never appear as an applied repair command',
);
assert.deepEqual(
  migrations.slice(manifest.migrations.length, manifest.migrations.length + 1)
    .map(migration => migration.version),
  ['20260813120000'],
  '20260813120000 must immediately follow the accepted baseline',
);
assert.equal(
  sha256(readFileSync(resolve(migrationsDirectory, pending.filename))),
  pending.sha256,
  `SHA-256 mismatch for pending migration ${pending.filename}`,
);

const candidateBundleVersions = [
  ...candidateBundle.matchAll(/^-- Migration: (\d{14})_[a-z0-9_]+\.sql$/gm),
].map(match => match[1]);
assert.deepEqual(
  candidateBundleVersions,
  migrations.slice(23, 29).map(migration => migration.version),
  'Hosted candidate bundle must contain exact canonical migrations 24-29',
);
assert(candidateBundle.includes(`-- Candidate SHA-256: ${pending.sha256}`));
assert(candidateBundle.includes(`'${pending.sha256}'::text AS candidate_sha256`));
assert(candidateBundle.includes("'hosted_candidate_20260813120000_empty_ledger'::text AS check_name"));
assert(candidateBundle.includes('actual_policies <> 24'));
assert(candidateBundle.includes('actual_target_policy_count <> 12'));
assert(candidateBundle.includes('invalid_template_exercise_reference_count <> 0'));
assert.equal(
  /^BEGIN;$/gm.test(candidateBundle),
  true,
  'Hosted candidate bundle must open an explicit transaction',
);
assert.equal(
  (candidateBundle.match(/^COMMIT;$/gm) ?? []).length,
  1,
  'Hosted candidate bundle must commit exactly once',
);
assert.equal(
  /\b(?:insert\s+into|update|delete\s+from)\s+supabase_migrations\.schema_migrations\b/i
    .test(candidateBundle),
  false,
  'Hosted candidate bundle must not write migration metadata',
);

for (const checkpoint of [
  '01_ledger_state',
  '02_catalog_invariance',
  '03_rls_policy_fingerprint',
  '04_wte_cross_reference_validation',
]) {
  assert(candidateCheckpoints.includes(`'${checkpoint}'`), `Missing candidate checkpoint ${checkpoint}`);
}
assert(candidateCheckpoints.includes(pending.version));
assert(candidateCheckpoints.includes('2ca877870fcd665e0b6b17e72483595e'));
assert(candidateCheckpoints.includes('ac1bee7169390a875ee45a8e40cb747f'));
assert.equal(
  /^\s*(?:insert|update|delete|merge|create|alter|drop|grant|revoke|truncate|comment|set|reset)\b/im
    .test(candidateCheckpoints),
  false,
  'Hosted candidate checkpoints must remain read-only',
);
assert(productionPreflightSummary.includes("'phase_1b_migration_29_production_preflight'"));
assert(productionPreflightSummary.includes('invalid_exercise_count'));
assert(productionPreflightSummary.includes('invalid_template_count'));
assert(productionPreflightSummary.includes('invalid_wte_reference_count'));
assert(productionPreflightSummary.includes('unexpected_policy_count'));
assert(productionPreflightSummary.includes('missing_policy_count'));
assert.equal(
  /^\s*(?:insert|update|delete|merge|create|alter|drop|grant|revoke|truncate|comment|set|reset)\b/im
    .test(productionPreflightSummary),
  false,
  'Production migration 29 preflight summary must remain read-only',
);

const candidateProcedureStages = [
  'hosted_apply_01_23_empty_ledger.sql',
  'hosted_smith_collision_fixture.sql',
  'hosted_apply_24_29_candidate.sql',
  'hosted_candidate_29_checkpoints.sql',
  'rls_global_content.test.sql',
];
candidateProcedureStages.reduce((previousIndex, stage) => {
  const index = candidateProcedure.indexOf(stage, previousIndex + 1);
  assert(index > previousIndex, `Candidate procedure stage is missing or out of order: ${stage}`);
  return index;
}, -1);
assert(candidateProcedure.includes(pending.sha256));
assert(candidateProcedure.includes('TAP plan `1..75`'));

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

const evidenceManifestPath = resolve(hostedEvidenceRoot, 'evidence-manifest.json');
const evidenceManifest = JSON.parse(readFileSync(evidenceManifestPath, 'utf8'));
assert.equal(
  evidenceManifest.manifest_schema,
  'coachflow.hosted-disposable-ledger-rehearsal-evidence/v1',
);
assert.equal(evidenceManifest.status, 'passed');
assert.equal(evidenceManifest.hash_algorithm, 'sha256');
assert.equal(evidenceManifest.artifact_count, 75);
assert.equal(evidenceManifest.artifacts.length, evidenceManifest.artifact_count);

for (const artifact of evidenceManifest.artifacts) {
  assert.match(artifact.path, /^(?:cli|snapshots)\/|^sql-editor-checkpoints\.csv$/);
  assert.match(artifact.sha256, /^[a-f0-9]{64}$/);
  const artifactBytes = readFileSync(resolve(hostedEvidenceRoot, artifact.path));
  assert.equal(artifactBytes.length, artifact.bytes, `Evidence size drift: ${artifact.path}`);
  assert.equal(sha256(artifactBytes), artifact.sha256, `Evidence hash drift: ${artifact.path}`);
  const artifactText = artifactBytes.toString('utf8');
  assert.equal(artifactText.includes('wawvjwniavdmnzyozlbj'), false, `Clear disposable ref in ${artifact.path}`);
  assert.equal(artifactText.includes('aws-1-eu-west-1.pooler.supabase.com'), false, `Clear pooler host in ${artifact.path}`);
  assert.equal(artifactText.includes('rehearsal@example.invalid'), false, `Synthetic email in ${artifact.path}`);
  assert.equal(artifactText.includes('e085b5ab-1834-4266-91d1-a2e8431f7004'), false, `Synthetic Auth UUID in ${artifact.path}`);
  assert.equal(
    /postgres(?:ql)?:\/\/(?!<REDACTED>@)/i.test(artifactText),
    false,
    `Unredacted database URL in ${artifact.path}`,
  );
}

const beforeSnapshot = parseCsv(readFileSync(
  resolve(hostedEvidenceRoot, 'snapshots/ledger-before-recovery-empty.csv'),
  'utf8',
));
const afterSnapshot = parseCsv(readFileSync(
  resolve(hostedEvidenceRoot, 'snapshots/ledger-after-recovery-applied.csv'),
  'utf8',
));
assert.equal(beforeSnapshot.length, 26);
assert.equal(afterSnapshot.length, 26);
assert.deepEqual(beforeSnapshot.map(row => row.section), afterSnapshot.map(row => row.section));
assert.equal(new Set(beforeSnapshot.map(row => row.section)).size, 26);

const beforeLedger = beforeSnapshot.find(row => row.section === '01_migration_ledger');
const afterLedger = afterSnapshot.find(row => row.section === '01_migration_ledger');
assert.equal(beforeLedger.object_count, '0');
assert.deepEqual(JSON.parse(beforeLedger.details).versions, []);
assert.equal(afterLedger.object_count, '28');
assert.deepEqual(JSON.parse(afterLedger.details).versions, manifest.migrations.map(entry => entry.version));
assert.equal(JSON.parse(afterLedger.details).must_remain_pending, pending.version);

const stableProjection = rows => rows
  .filter(row => row.section !== '01_migration_ledger')
  .map(({ section, object_count, fingerprint, details }) => ({
    section,
    object_count,
    fingerprint,
    details,
  }));
assert.deepEqual(
  stableProjection(afterSnapshot),
  stableProjection(beforeSnapshot),
  'Hosted rehearsal changed snapshot sections 02-26',
);

const expectedSnapshotCounts = new Map([
  ['02_public_tables_and_columns', '128'],
  ['03_public_indexes', '36'],
  ['04_rls_policies', '18'],
  ['05_public_functions', '5'],
  ['06_application_triggers', '12'],
  ['07_public_constraints', '39'],
  ['08_extensions', '5'],
  ['09_system_exercises', '293'],
  ['10_system_templates', '7'],
  ['11_system_template_children', '24'],
  ['26_security_acl', '152'],
]);
for (const [section, expectedCount] of expectedSnapshotCounts) {
  assert.equal(beforeSnapshot.find(row => row.section === section)?.object_count, expectedCount);
}

const cliEvidenceDirectory = resolve(hostedEvidenceRoot, 'cli');
const cliEvidenceNames = readdirSync(cliEvidenceDirectory).sort();
assert.equal(cliEvidenceNames.length, 72, 'Expected all 72 CLI lab artifacts');
const repairEvidenceNames = cliEvidenceNames.filter(name => /^09-apply-metadata-\d{14}\.txt$/.test(name));
assert.equal(repairEvidenceNames.length, 28, 'Expected 28 single-version repair logs');
for (const version of manifest.migrations.map(entry => entry.version)) {
  const repairName = `09-apply-metadata-${version}.txt`;
  assert(repairEvidenceNames.includes(repairName), `Missing repair evidence for ${version}`);
  assert(
    readFileSync(resolve(cliEvidenceDirectory, repairName), 'utf8')
      .includes(`Repaired migration history: [${version}] => applied`),
    `Repair evidence does not confirm applied status for ${version}`,
  );
}

const finalMatrix = parseMigrationMatrix(readFileSync(
  resolve(cliEvidenceDirectory, '11-list-final.txt'),
  'utf8',
));
assert.deepEqual(
  finalMatrix.map(row => row.local).filter(Boolean),
  [...manifest.migrations.map(entry => entry.version), pending.version],
);
assert.deepEqual(
  finalMatrix.map(row => row.remote).filter(Boolean),
  manifest.migrations.map(entry => entry.version),
);

const finalDryRun = readFileSync(resolve(cliEvidenceDirectory, '12-final-dry-run.txt'), 'utf8');
assert.match(finalDryRun, /DRY RUN: migrations will \*not\* be pushed to the database\./);
assert.match(finalDryRun, /20260813120000_harden_global_content_rls\.sql/);
assert.deepEqual(
  [...new Set(finalDryRun.match(/(?<!\d)20\d{12}(?!\d)/g) ?? [])],
  [pending.version],
);

const checkpoints = parseCsv(readFileSync(
  resolve(hostedEvidenceRoot, 'sql-editor-checkpoints.csv'),
  'utf8',
));
assert.equal(checkpoints.length, 6);
assert(checkpoints.every(checkpoint => checkpoint.result === 'passed'));
assert.equal(checkpoints.find(row => row.checkpoint === 'bundle_migrations_24_28')?.system_exercises, '293');
assert.equal(checkpoints.find(row => row.checkpoint === 'bundle_migrations_24_28')?.synthetic_smith_rows, '1');

assert(hostedProcedure.includes('успешно выполнено 2026-08-22'));
assert(hostedProcedure.includes('Trim([char]96)'));
assert(hostedAttestation.includes('PASS — rehearsal complete; production unchanged'));
assert(hostedAttestation.includes('Migration 29 не применялась'));
assert(phase1bPlan.includes('план подготовлен; выполнение не разрешено'));
assert(phase1bPlan.includes('20260813120000_harden_global_content_rls.sql'));
assert(phase1bPlan.includes('Не делать automatic rollback через reverted repair'));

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
