import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import {
  loadMigrations,
  migrationBundlePath,
  renderMigrationBundle,
} from './lib/migrations.mjs';

const checkOnly = process.argv.slice(2).includes('--check');
const migrations = loadMigrations();
const expectedBundle = renderMigrationBundle(migrations);

if (checkOnly) {
  if (!existsSync(migrationBundlePath)) {
    throw new Error('Migration bundle is missing. Run npm.cmd run db:bundle.');
  }

  const actualBundle = readFileSync(migrationBundlePath, 'utf8');
  if (actualBundle !== expectedBundle) {
    throw new Error(
      'Migration bundle differs from supabase/migrations. Run npm.cmd run db:bundle and commit the result.',
    );
  }

  console.log(`Migration bundle is current: ${migrations.length} migrations in canonical order.`);
  process.exit(0);
}

const temporaryPath = `${migrationBundlePath}.tmp`;
try {
  writeFileSync(temporaryPath, expectedBundle, 'utf8');
  renameSync(temporaryPath, migrationBundlePath);
} finally {
  rmSync(temporaryPath, { force: true });
}

console.log(`Generated migration bundle from ${migrations.length} canonical migrations.`);
