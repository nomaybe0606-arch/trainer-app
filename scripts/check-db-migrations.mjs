import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  loadMigrations,
  migrationBundlePath,
  renderMigrationBundle,
} from './lib/migrations.mjs';

const migrations = loadMigrations();
const bundle = readFileSync(migrationBundlePath, 'utf8');

assert.equal(
  bundle,
  renderMigrationBundle(migrations),
  'manual_apply_all_migrations.sql must be generated only from supabase/migrations',
);

const markers = [...bundle.matchAll(/^-- Migration: (.+\.sql)$/gm)].map(match => match[1]);
assert.deepEqual(
  markers,
  migrations.map(migration => migration.filename),
  'bundle migration markers must match the canonical chronological catalog exactly once',
);
assert.equal(new Set(markers).size, markers.length, 'bundle migration markers must be unique');

[
  'AUTO-GENERATED FILE. DO NOT EDIT.',
  'only a convenience artifact for an EMPTY/NEW Supabase database',
  'NEVER rerun the complete history on an existing or production database',
  'apply only migrations not yet recorded in migration history',
].forEach(warning => assert(bundle.includes(warning), `bundle safety warning is missing: ${warning}`));

console.log(`Database migration checks passed: ${migrations.length} unique migrations, bundle is exact.`);
