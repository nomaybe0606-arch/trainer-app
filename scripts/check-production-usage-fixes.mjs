import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { orderExerciseCategories } from '../src/lib/exerciseCategoryOrder.ts';
import { searchExercises } from '../src/lib/exerciseSearch.ts';
import { removeWorkoutSetState } from '../src/lib/workoutState.ts';
import { reconcileRescheduledWorkouts } from '../src/lib/workoutCache.ts';
import { workoutLoadFailureMessage } from '../src/lib/workoutLoadRecovery.ts';

const standard = {
  id: 'standard-plie', name: 'Приседание плие', muscle_group: 'Ягодичные',
  equipment: 'Без оборудования', pattern: 'присед', goal: '', notes: '', is_custom: false,
};
const back = { ...standard, id: 'back', name: 'Тяга блока', muscle_group: 'Спина' };
const selectedMainCategory = 'Спина';
assert.deepEqual([standard, back].filter(item => item.muscle_group === selectedMainCategory).map(item => item.id), ['back']);
assert.equal(searchExercises([standard, back], 'плие')[0]?.exercise.id, 'standard-plie');
assert.equal(searchExercises([standard, back], 'ПЛИЁ')[0]?.exercise.id, 'standard-plie');

assert.deepEqual(orderExerciseCategories(['Кардио', 'Бицепс', 'Спина', 'Ноги', 'Приводящие', 'Квадрицепс', 'Бицепс', 'Грудь']),
  ['all', 'Спина', 'Грудь', 'Квадрицепс', 'Ноги', 'Бицепс', 'Приводящие', 'Кардио']);

const initialSets = [
  { id: 'set-a', set_number: 1, weight: 60, reps: 12, baseWeight: 55 },
  { id: 'set-b', set_number: 2, weight: 65, reps: 10, baseWeight: 60 },
  { id: 'set-c', set_number: 3, weight: 70, reps: 8, baseWeight: 65 },
];
const initial = [{ id: 'exercise', sets: initialSets }];
for (const [deleted, expected] of [
  ['set-a', ['set-b', 'set-c']],
  ['set-b', ['set-a', 'set-c']],
  ['set-c', ['set-a', 'set-b']],
]) {
  const remaining = removeWorkoutSetState(initial, 'exercise', deleted)[0].sets;
  assert.deepEqual(remaining.map(set => set.id), expected);
  assert.deepEqual(remaining.map(set => set.set_number), [1, 2]);
  assert.deepEqual(remaining.map(set => [set.weight, set.reps, set.baseWeight]),
    expected.map(id => {
      const set = initialSets.find(item => item.id === id);
      return [set.weight, set.reps, set.baseWeight];
    }));
}
let consecutive = removeWorkoutSetState(initial, 'exercise', 'set-a');
consecutive = removeWorkoutSetState(consecutive, 'exercise', 'set-b');
assert.deepEqual(consecutive[0].sets, [{ ...initialSets[2], set_number: 1 }]);

const undated = {
  id: 'source', name: 'Тренировка без даты', status: 'draft', template_id: null,
  scheduled_date: null, scheduled_time: null,
};
const appointment = {
  id: 'target', name: 'Тренировка', status: 'draft', template_id: 'old-template',
  scheduled_date: '2099-02-02', scheduled_time: '17:00:00',
};
const merged = reconcileRescheduledWorkouts([undated, appointment], 'source', 'target', '2099-02-02', '17:00');
assert.deepEqual(merged.map(workout => workout.id), ['target']);
assert.equal(merged[0].name, undated.name);
assert.equal(merged[0].template_id, null);
assert.equal(merged[0].scheduled_time, '17:00:00');
const refetched = [appointment];
assert.deepEqual(refetched.map(workout => workout.id), ['target']);
const freeTime = reconcileRescheduledWorkouts([undated], 'source', 'source', '2099-02-03', '18:00');
assert.equal(freeTime.length, 1);
assert.equal(freeTime[0].scheduled_date, '2099-02-03');
assert.equal(freeTime[0].id, 'source');
const dated = { ...undated, scheduled_date: '2099-02-01', scheduled_time: '09:00:00' };
const movedDated = reconcileRescheduledWorkouts([dated], 'source', 'source', '2099-02-04', '12:00');
assert.deepEqual(movedDated.map(workout => workout.id), ['source']);
const mergedDated = reconcileRescheduledWorkouts([dated, appointment], 'source', 'target', '2099-02-02', '17:00');
assert.deepEqual(mergedDated.map(workout => workout.id), ['target']);
assert.deepEqual(reconcileRescheduledWorkouts(merged, 'target', 'target', '2099-02-02', '17:00'), merged);
assert.deepEqual(reconcileRescheduledWorkouts(refetched, 'target', 'target', '2099-02-02', '17:00')?.map(workout => workout.id), ['target']);

const onlineError = workoutLoadFailureMessage(true);
const offlineError = workoutLoadFailureMessage(false);
assert.match(onlineError, /^Не удалось загрузить тренировку/);
assert.match(offlineError, /Проверьте соединение/);
assert.ok(!onlineError.includes('соединение'));
const progression = readFileSync(new URL('../src/components/ProgressionView.tsx', import.meta.url), 'utf8');
const builder = readFileSync(new URL('../src/components/WorkoutBuilder.tsx', import.meta.url), 'utf8');
const service = readFileSync(new URL('../src/lib/workoutService.ts', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../src/components/ClientProfile.tsx', import.meta.url), 'utf8');
const dashboard = readFileSync(new URL('../src/components/Dashboard.tsx', import.meta.url), 'utf8');
const m32 = readFileSync(new URL('../supabase/migrations/20260906120000_transactional_workout_mutations.sql', import.meta.url), 'utf8');
assert.ok(!progression.includes('РќРµ СѓРґР°Р»РѕСЃСЊ'));
assert.match(progression, /Повторить/);
assert.match(progression, /addEventListener\('online'/);
assert.match(progression, /key=\{set\.id\}/);
assert.match(progression, /await setSaveQueueRef\.current\.drain\(\);[\s\S]*?await deleteWorkoutSet\(setId, exerciseId/);
assert.match(service, /update\(\{ set_number: index \+ 1 \}\)[\s\S]*?\.eq\('id', id\)/);
assert.ok(profile.indexOf('reconcileRescheduledWorkouts') < profile.indexOf('setEditingSchedule(null)', profile.indexOf('const saveWorkoutSchedule')));
assert.match(profile, /rescheduleWorkout\(\s*editingSchedule\.workoutId,\s*editingSchedule\.date,\s*editingSchedule\.time \|\| null/);
assert.match(profile, /code === '23505'[\s\S]*?Обе тренировки сохранены/);
assert.match(dashboard, /clientWorkouts\.length > 0 && !selectedWorkoutId/);
assert.match(dashboard, /workout\.status === 'scheduled' \|\| workout\.status === 'draft'/);
assert.match(dashboard, /selectedWorkoutId && selectedWorkoutId !== 'new'[\s\S]*?rescheduleWorkout\(selectedWorkoutId, selectedDate, selectedTime\)[\s\S]*?scheduleEmptyWorkout/);
assert.match(builder, /availableScheduleSlots\.length > 0 && !window\.confirm/);
assert.match(m32, /IF NOT v_target_has_exercises THEN[\s\S]*?SET workout_id = v_target\.id[\s\S]*?DELETE FROM public\.workouts WHERE id = p_workout_id;[\s\S]*?RETURN v_target\.id/);
assert.match(m32, /A populated workout already occupies this schedule slot/);
for (const source of [progression, builder]) {
  assert.match(source, /useKeyboardAwareSheetScroll/);
  assert.match(source, /standardExercises = useMemo\(\(\) => \[\./);
  assert.match(source, /orderExerciseCategories/);
  assert.match(source, /setMuscleFilter\('all'\)/);
}
console.log('Production usage targeted regressions passed.');
