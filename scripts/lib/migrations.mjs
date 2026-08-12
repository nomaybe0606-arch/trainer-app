import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export const migrationsDirectory = resolve(repositoryRoot, 'supabase/migrations');
export const migrationBundlePath = resolve(repositoryRoot, 'supabase/manual_apply_all_migrations.sql');

const migrationFilenamePattern = /^(\d{14})_[a-z0-9_]+\.sql$/;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

const normalizeSql = (buffer, filename) => {
  if (buffer.length >= 3 && buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF) {
    throw new Error(`${filename} must not contain a UTF-8 BOM`);
  }

  let sql;
  try {
    sql = utf8Decoder.decode(buffer);
  } catch (error) {
    throw new Error(`${filename} is not valid UTF-8`, { cause: error });
  }

  if (sql.includes('\uFFFD')) {
    throw new Error(`${filename} contains an invalid replacement character`);
  }

  const normalized = sql.replace(/\r\n?/g, '\n').replace(/\n+$/g, '');
  return `${normalized}\n`;
};

export const loadMigrations = () => {
  const sqlFilenames = readdirSync(migrationsDirectory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.sql'))
    .map(entry => entry.name);

  const migrations = sqlFilenames.map(filename => {
    const match = migrationFilenamePattern.exec(filename);
    if (!match) {
      throw new Error(
        `Invalid migration filename: ${filename}. Expected a 14-digit version and a lowercase snake_case name.`,
      );
    }

    return {
      filename,
      version: match[1],
      sql: normalizeSql(readFileSync(resolve(migrationsDirectory, filename)), filename),
    };
  }).sort((left, right) => left.filename < right.filename ? -1 : left.filename > right.filename ? 1 : 0);

  if (migrations.length === 0) {
    throw new Error('No SQL migrations were found');
  }

  const versions = new Set();
  migrations.forEach((migration, index) => {
    if (versions.has(migration.version)) {
      throw new Error(`Duplicate migration version: ${migration.version}`);
    }
    versions.add(migration.version);

    if (index > 0 && migrations[index - 1].version >= migration.version) {
      throw new Error(
        `Migration versions are not strictly increasing: ${migrations[index - 1].filename}, ${migration.filename}`,
      );
    }
  });

  return migrations;
};

export const renderMigrationBundle = migrations => {
  const header = `-- AUTO-GENERATED FILE. DO NOT EDIT.\n` +
    `-- Canonical source: supabase/migrations/*.sql\n` +
    `-- Generate: npm.cmd run db:bundle\n` +
    `-- Verify: npm.cmd run check:db-migrations\n` +
    `--\n` +
    `-- DEPLOYMENT SAFETY\n` +
    `-- 1. This bundle is only a convenience artifact for an EMPTY/NEW Supabase database.\n` +
    `-- 2. NEVER rerun the complete history on an existing or production database.\n` +
    `-- 3. Existing databases must apply only migrations not yet recorded in migration history.\n` +
    `-- 4. Historical data-repair migrations can update or delete data by design.\n` +
    `-- 5. This file intentionally does not wrap or rewrite the source migrations.\n` +
    `-- 6. Manual SQL Editor execution does not automatically record Supabase migration versions.\n\n`;

  const sections = migrations.map((migration, index) => {
    const ordinal = String(index + 1).padStart(String(migrations.length).length, '0');
    const total = String(migrations.length).padStart(String(migrations.length).length, '0');
    return `-- ============================================================================\n` +
      `-- Migration: ${migration.filename}\n` +
      `-- Position: ${ordinal}/${total}\n` +
      `-- ============================================================================\n\n` +
      migration.sql;
  });

  return `${header}${sections.join('\n')}`;
};
