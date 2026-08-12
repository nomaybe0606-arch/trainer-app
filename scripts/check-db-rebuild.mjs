import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = resolve(repositoryRoot, 'supabase/config.toml');

const commandAvailable = command => {
  const result = spawnSync(command, ['--version'], { encoding: 'utf8', shell: false, cwd: repositoryRoot });
  return result.status === 0;
};

const missing = [];
if (!existsSync(configPath)) missing.push('supabase/config.toml (run supabase init first)');
if (!commandAvailable('supabase')) missing.push('Supabase CLI');
if (!commandAvailable('docker')) missing.push('Docker');

if (missing.length > 0) {
  console.error('Local clean database rebuild cannot run yet. Missing prerequisites:');
  missing.forEach(item => console.error(`- ${item}`));
  console.error('No remote database was contacted or changed.');
  process.exit(1);
}

const reset = spawnSync('supabase', ['db', 'reset', '--local'], {
  encoding: 'utf8',
  shell: false,
  stdio: 'inherit',
  cwd: repositoryRoot,
});
if (reset.status !== 0) process.exit(reset.status ?? 1);

const tests = spawnSync('supabase', ['test', 'db', '--local'], {
  encoding: 'utf8',
  shell: false,
  stdio: 'inherit',
  cwd: repositoryRoot,
});
process.exit(tests.status ?? 1);
