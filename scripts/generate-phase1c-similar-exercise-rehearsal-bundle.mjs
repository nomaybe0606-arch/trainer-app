import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationRelative =
  'supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql';
const outputRelative =
  'supabase/rehearsal/hosted_apply_31_similar_exercise_candidate.sql';
const checkOnly = process.argv.includes('--check');

const normalize = value => value.replace(/\r\n?/g, '\n');
const migration = normalize(readFileSync(resolve(root, migrationRelative), 'utf8'))
  .replace(/\n+$/g, '') + '\n';
const hash = createHash('sha256').update(migration, 'utf8').digest('hex');

const header = `-- AUTO-GENERATED FILE. DO NOT EDIT.\n` +
  `-- Source: ${migrationRelative}\n` +
  `-- Generator: scripts/generate-phase1c-similar-exercise-rehearsal-bundle.mjs\n` +
  `-- Candidate SHA-256: ${hash}\n` +
  `-- Disposable qualification only. Never run against production.\n` +
  `-- This bundle contains no migration-ledger DML and no earlier migration.\n\n`;

const footer = `\nSELECT\n` +
  `  'migration_31_candidate_applied_factually'::text AS checkpoint,\n` +
  `  '${hash}'::text AS candidate_sha256,\n` +
  `  to_regprocedure('public.validate_exercise_similarity_target()') IS NOT NULL\n` +
  `    AS validator_function_present,\n` +
  `  EXISTS (\n` +
  `    SELECT 1 FROM pg_catalog.pg_trigger AS trigger_row\n` +
  `    WHERE trigger_row.tgrelid = 'public.exercise_library'::regclass\n` +
  `      AND trigger_row.tgname = 'validate_exercise_similarity_target'\n` +
  `      AND NOT trigger_row.tgisinternal\n` +
  `  ) AS validator_trigger_present;\n`;

const expected = header + 'BEGIN;\n\n' + migration + '\nCOMMIT;\n' + footer;
const outputPath = resolve(root, outputRelative);

if (checkOnly) {
  const actual = normalize(readFileSync(outputPath, 'utf8'));
  if (actual !== expected) {
    throw new Error(`${outputRelative} is stale; regenerate it locally.`);
  }
  console.log(`Verified ${outputRelative} (${hash}).`);
} else {
  writeFileSync(outputPath, expected, 'utf8');
  console.log(`Generated ${outputRelative} (${hash}).`);
}

