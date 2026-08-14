import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = resolve(repositoryRoot, 'supabase/config.toml');
const localSupabaseCliPath = resolve(repositoryRoot, 'node_modules/supabase/dist/supabase.js');

const commandAvailable = command => {
  const result = spawnSync(command, ['--version'], { encoding: 'utf8', shell: false, cwd: repositoryRoot });
  return result.status === 0;
};

const missing = [];
if (!existsSync(configPath)) missing.push('supabase/config.toml (run supabase init first)');
if (!existsSync(localSupabaseCliPath)) missing.push('project Supabase CLI (run npm ci first)');
if (!commandAvailable('docker')) missing.push('Docker');

if (missing.length > 0) {
  console.error('Local clean database rebuild cannot run yet. Missing prerequisites:');
  missing.forEach(item => console.error(`- ${item}`));
  console.error('No remote database was contacted or changed.');
  process.exit(1);
}

const runSupabase = args => spawnSync(process.execPath, [localSupabaseCliPath, ...args], {
  encoding: 'utf8',
  shell: false,
  stdio: 'inherit',
  cwd: repositoryRoot,
});

const reset = runSupabase(['db', 'reset', '--local']);
if (reset.status !== 0) process.exit(reset.status ?? 1);

const tests = runSupabase(['test', 'db', '--local']);
process.exit(tests.status ?? 1);
