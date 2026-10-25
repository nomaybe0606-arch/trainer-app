import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const source = async path => readFile(resolve(root, path), 'utf8');
const sha256 = value => createHash('sha256').update(value).digest('hex');

const frozen = new Map([
  ['supabase/migrations/20260813120000_harden_global_content_rls.sql', 'c586bb294d6335d482105c7bc6c5afa527e4e608e7a37ff89d6fb9750851a60d'],
  ['supabase/migrations/20260904120000_harden_workout_cross_reference_integrity.sql', '5b498dd3171b35cfa669c598b1e83a076045dbc979df80135204c635b8792f91'],
  ['supabase/migrations/20260904130000_harden_similar_exercise_integrity.sql', 'ae8632460f21ffc510083e4c95ac775c8814214bc311283dc083e49558ca899e'],
]);
for (const [path, expected] of frozen) {
  assert.equal(sha256(await source(path)), expected, `${path} changed after freeze`);
}

const migration = await source('supabase/migrations/20260906120000_transactional_workout_mutations.sql');
const rpcNames = [
  'save_workout_plan_atomic',
  'reschedule_workout_atomic',
  'replace_remaining_workout_sets_atomic',
];
for (const name of rpcNames) {
  assert.equal((migration.match(new RegExp(`CREATE FUNCTION public\\.${name}\\(`, 'g')) ?? []).length, 1);
  assert.match(migration, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}`));
  assert.match(migration, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}`));
}
assert.equal((migration.match(/SECURITY DEFINER/g) ?? []).length, 4, 'comment plus three functions expected');
assert.equal((migration.match(/SET search_path = pg_catalog/g) ?? []).length, 3);
assert.doesNotMatch(migration, /\b(?:ALTER|CREATE|DROP)\s+TABLE\b/i);
assert.doesNotMatch(migration, /supabase_migrations\.schema_migrations/i);
assert.doesNotMatch(migration, /trainer_profiles|client_measurements|storage\.|delete_trainer_account/i);

const workoutService = await source('src/lib/workoutService.ts');
const body = (name, next) => workoutService.slice(
  workoutService.indexOf(`export async function ${name}`),
  workoutService.indexOf(`export async function ${next}`, workoutService.indexOf(`export async function ${name}`)),
);
const save = body('saveWorkoutPlan', 'saveWorkoutSets');
const replace = workoutService.slice(workoutService.indexOf('async function replaceExerciseAtomic'),workoutService.indexOf('export async function addWorkoutExerciseToPlan'));
const reschedule = body('rescheduleWorkout', 'scheduleEmptyWorkout');
assert.match(save, /\.rpc\('save_workout_plan_atomic'/);
assert.match(replace, /\.rpc\('replace_workout_exercise_atomic'/);
assert.match(replace, /snapshot, true, orderedIds/);
const replacement = await source('supabase/migrations/20261026120000_atomic_exercise_replacement.sql');
assert.match(replacement, /public\.replace_remaining_workout_sets_atomic\(/);
assert.match(replacement, /SECURITY INVOKER/);
assert.doesNotMatch(replacement, /\b(?:ALTER|CREATE|DROP)\s+TABLE\b/i);
assert.match(reschedule, /\.rpc\('reschedule_workout_atomic'/);
for (const [name, implementation] of [['save', save], ['replace', replace], ['reschedule', reschedule]]) {
  assert.doesNotMatch(implementation, /\.from\(/, `${name} still contains browser-side table mutations`);
}

const finish = body('finishWorkout', 'rescheduleWorkout');
assert.match(finish, /\.from\('workouts'\)/);
assert.doesNotMatch(finish, /_atomic|\.rpc\(/, 'finalize flow changed scope');
const remove = workoutService.slice(workoutService.indexOf('export async function deleteWorkoutCompletely'));
assert.equal((remove.match(/\.from\('workouts'\)/g) ?? []).length, 1);

const builder = await source('src/components/WorkoutBuilder.tsx');
assert.match(builder, /expectedUpdatedAt: workoutUpdatedAtRef\.current/);
const detailLoader = await source('src/lib/workoutDetail.ts');
assert.match(detailLoader, /trainer_id, template_id/);
assert.match(detailLoader, /scheduled_date, scheduled_time, updated_at/);
assert.match(builder, /workoutDetailQueryOptions/);

console.log('Migration 32 scope/integration checks passed; M29-M31 hashes remain frozen.');
