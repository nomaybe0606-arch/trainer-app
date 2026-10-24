import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => readFile(path.join(root, relative), 'utf8');
const failures = [];
const assert = (condition, message) => {
  if (!condition) failures.push(message);
};

const expectedM32Sha = '5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084';
const m32Path = 'supabase/migrations/20260906120000_transactional_workout_mutations.sql';
const m32 = await readFile(path.join(root, m32Path));
const m32Sha = createHash('sha256').update(m32).digest('hex');
assert(m32Sha === expectedM32Sha, `M32 SHA changed: expected ${expectedM32Sha}, got ${m32Sha}`);

const viteConfig = await read('vite.config.ts');
assert(viteConfig.includes("env.VITE_DATA_PROVIDER?.trim() || 'supabase'"), 'Missing fail-safe Supabase default');
assert(viteConfig.includes("mode === 'production'"), 'Production Timeweb guard is missing');
assert(viteConfig.includes("'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'"), 'Supabase production env validation was removed');

const providerConfig = await read('src/data/provider/config.ts');
const timewebProvider = await read('src/data/provider/timeweb/index.ts');
assert(providerConfig.includes("|| 'supabase'"), 'Runtime provider default is not Supabase');
assert(timewebProvider.includes('pre-migration stub'), 'Timeweb provider is not explicitly fail-closed');

async function sourceFilesUnder(directory) {
  const entries = await readdir(path.join(root, directory), { withFileTypes: true });
  const files = await Promise.all(entries.map(async entry => {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFilesUnder(relative);
    return /\.tsx?$/.test(entry.name) ? [relative] : [];
  }));
  return files.flat();
}

const sourceFiles = await sourceFilesUnder('src');
const source = (await Promise.all(sourceFiles.map(read))).join('\n');
const rpcNames = [...source.matchAll(/\.rpc\(['"]([^'"]+)['"]/g)].map(match => match[1]);
const expectedRpc = [
  'delete_trainer_account',
  'replace_remaining_workout_sets_atomic',
  'reschedule_workout_atomic',
  'save_workout_plan_atomic',
];
assert(
  JSON.stringify([...new Set(rpcNames)].sort()) === JSON.stringify(expectedRpc),
  `Unexpected frontend RPC inventory: ${[...new Set(rpcNames)].sort().join(', ')}`,
);
assert(!source.includes('.storage.from('), 'Unexpected Supabase Storage use was added');
assert(!source.includes('.functions.invoke('), 'Unexpected Supabase Edge Function use was added');

const copyManifest = JSON.parse(await read('supabase/timeweb/copy-manifest.json'));
const manifestTables = copyManifest.stages.flatMap(stage => stage.tables);
const expectedPublicTables = [
  'public.client_measurements', 'public.clients', 'public.exercise_library',
  'public.feedback', 'public.trainer_favorite_exercises',
  'public.trainer_hidden_exercises', 'public.trainer_profiles',
  'public.user_roles', 'public.workout_exercise_group_slots',
  'public.workout_exercise_groups', 'public.workout_exercise_sets',
  'public.workout_exercises', 'public.workout_template_exercise_groups',
  'public.workout_template_exercises', 'public.workout_templates',
  'public.workouts',
];
const actualPublicTables = manifestTables.filter(name => name.startsWith('public.')).sort();
assert(JSON.stringify(actualPublicTables) === JSON.stringify(expectedPublicTables), 'Copy manifest public-table inventory differs from the canonical 16 tables');
assert(copyManifest.mode === 'copy-not-move', 'Copy manifest must never describe a move');
assert(copyManifest.copySupabaseSessions === false, 'Supabase sessions must not be copied');

const routes = await read('server/src/routes/manifest.ts');
for (const requiredRoute of [
  '/api/auth/login', '/api/auth/refresh', '/api/auth/me', '/api/clients',
  '/api/exercises', '/api/templates', '/api/workouts/save',
  '/api/feedback/new-count', '/api/account',
]) {
  assert(routes.includes(requiredRoute), `Missing future RU route contract: ${requiredRoute}`);
}

if (failures.length > 0) {
  console.error('Timeweb pre-migration check failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Timeweb pre-migration check passed.');
console.log(`- provider default: supabase`);
console.log(`- timeweb production activation: blocked`);
console.log(`- frontend RPC inventory: ${expectedRpc.join(', ')}`);
console.log(`- public copy tables: ${actualPublicTables.length}`);
console.log(`- M32 SHA: ${m32Sha}`);
