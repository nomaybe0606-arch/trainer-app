import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const migrationPath = 'supabase/migrations/20260908120000_add_exercise_group_foundation.sql';
const testPath = 'supabase/tests/database/exercise_groups.test.sql';
const frozenM32Path = 'supabase/migrations/20260906120000_transactional_workout_mutations.sql';
const migration = readFileSync(migrationPath, 'utf8');
const test = readFileSync(testPath, 'utf8');
const frozenM32 = readFileSync(frozenM32Path);

assert.equal(
  createHash('sha256').update(frozenM32).digest('hex'),
  '5776fd9395ec48d1c8945a7b563a50704094a8591d0ad26e3081176a601a9084',
  'Frozen M32 candidate changed',
);

for (const marker of [
  'CREATE TABLE public.workout_exercise_groups',
  'CREATE TABLE public.workout_exercise_group_slots',
  'ADD COLUMN group_slot_id uuid',
  'ADD COLUMN continuation_index integer NOT NULL DEFAULT 0',
  'ADD COLUMN round_offset integer NOT NULL DEFAULT 0',
  'CREATE TABLE public.workout_template_exercise_groups',
  'ADD COLUMN group_id uuid',
  'ADD COLUMN group_order integer',
  'UNIQUE (id, workout_id)',
  'workout_exercises_slot_continuation_idx',
  'DEFERRABLE INITIALLY DEFERRED',
  'normalize_exercise_group_singletons',
  'assert_exercise_group_integrity',
  'save_workout_plan_atomic_m32_base',
  'reschedule_workout_atomic_m32_base',
  'replace_remaining_workout_sets_atomic_m32_base',
  'SET group_slot_id = source_slot_id',
  'continuation_index = next_continuation_index',
  'round_offset = source_round_offset + completed_source_count',
]) {
  assert(migration.includes(marker), `Exercise-group migration marker missing: ${marker}`);
}

assert.doesNotMatch(migration, /\b(?:DROP|TRUNCATE)\s+TABLE\s+public\.(?:workouts|workout_exercises|workout_exercise_sets)\b/i);
assert.doesNotMatch(migration, /\bUPDATE\s+public\.workout_exercise_sets\b/i);
assert.match(migration, /REVOKE ALL ON FUNCTION public\.save_workout_plan_atomic_m32_base[\s\S]*authenticated/);
assert.match(migration, /group_slot_id\s*=\s*source_slot_id[\s\S]*continuation_index\s*=\s*next_continuation_index/);

const planned = Number(/SELECT plan\((\d+)\)/.exec(test)?.[1]);
const assertions = [...test.matchAll(/^SELECT\s+(?:is|lives_ok|throws_ok)\s*\(/gim)].length;
assert.equal(assertions, planned, 'Exercise-group pgTAP plan must match its assertion count');

for (const scenario of [
  'two logical slots form a superset',
  'three logical slots form a triset',
  'a singleton group dissolves',
  'full replacement preserves the logical slot',
  'partial replacement creates a segment, not a third group slot',
  'repeated partial replacement creates one contiguous continuation chain',
  'reorder moves a logical slot with every continuation segment',
  'a foreign trainer cannot edit a grouped workout',
  'group creation failure aborts the aggregate save',
  'reschedule merges a grouped workout into an empty target',
  'an exact template copy materializes fresh runtime logical slots',
]) {
  assert(test.includes(scenario), `Exercise-group pgTAP scenario missing: ${scenario}`);
}

console.log(`Exercise-group foundation checks passed: ${assertions} transactional assertions; M32 unchanged.`);
