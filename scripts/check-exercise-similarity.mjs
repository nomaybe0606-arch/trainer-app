import assert from 'node:assert/strict';
import { buildExerciseSimilarityProfile, findExerciseReplacements } from '../src/lib/exerciseSimilarity.ts';
import { partitionCompletedExerciseSets, replaceExercisePreservingPlan } from '../src/lib/exerciseReplacement.ts';
import { searchExercises } from '../src/lib/exerciseSearch.ts';

const exercise = (id, name, muscle_group, equipment = 'Тренажёр', pattern = '', extra = {}) => ({
  id, trainer_id: '', name, muscle_group, category: muscle_group, equipment,
  variation_type: 'none', pattern, goal: '', notes: '', is_custom: false, created_at: '', ...extra,
});

const names = results => results.map(result => result.exercise.name);
const before = (results, first, second) => names(results).indexOf(first) < names(results).indexOf(second);

const legPress = exercise('leg-press', 'Жим ногами в тренажёре', 'Квадрицепс');
const legCandidates = [
  exercise('deadlift', 'Становая тяга', 'Бицепс бедра', 'Штанга'),
  exercise('goblet', 'Кубковые приседания', 'Квадрицепс', 'Гантели'),
  exercise('smith', 'Приседания в Смите', 'Квадрицепс'),
  exercise('hack', 'Гакк-приседания', 'Квадрицепс'),
  exercise('single-leg', 'Жим ногами одной ногой', 'Квадрицепс'),
];
const legResults = findExerciseReplacements(legPress, legCandidates);
assert.equal(names(legResults)[0], 'Жим ногами одной ногой', 'exact mechanics should rank first');
assert(before(legResults, 'Гакк-приседания', 'Кубковые приседания'), 'machine squat should rank before free-weight alternative');
assert(!names(legResults).includes('Становая тяга'), 'deadlift must not be a leg-press replacement');
assert.equal(legResults[0]?.tier, 'direct');

const verticalPull = exercise('pulldown', 'Тяга верхнего блока к груди', 'Спина', 'Блок');
const pullResults = findExerciseReplacements(verticalPull, [
  exercise('row', 'Горизонтальная тяга к поясу', 'Спина', 'Блок'),
  exercise('pullup', 'Подтягивания', 'Спина', 'Без оборудования'),
  exercise('assisted', 'Подтягивания в гравитроне', 'Спина', 'Гравитрон'),
  exercise('hammer', 'Вертикальная тяга в Hammer', 'Спина', 'Тренажёр'),
]);
assert.equal(names(pullResults)[0], 'Вертикальная тяга в Hammer');
assert(before(pullResults, 'Подтягивания в гравитроне', 'Горизонтальная тяга к поясу'));
assert(pullResults.find(result => result.exercise.id === 'row')?.tier !== 'direct');

const chestPress = exercise('press', 'Жим от груди в тренажёре', 'Грудь');
const chestResults = findExerciseReplacements(chestPress, [
  exercise('fly', 'Сведение рук в тренажёре бабочка', 'Грудь'),
  exercise('db-press', 'Жим гантелей лёжа', 'Грудь', 'Гантели'),
  exercise('machine-press', 'Жим от груди в другом тренажёре', 'Грудь'),
]);
assert.equal(names(chestResults)[0], 'Жим от груди в другом тренажёре');
assert(before(chestResults, 'Жим гантелей лёжа', 'Сведение рук в тренажёре бабочка'));

const curl = exercise('curl', 'Сгибание ног лёжа', 'Бицепс бедра');
const curlResults = findExerciseReplacements(curl, [
  exercise('rdl', 'Румынская тяга', 'Бицепс бедра', 'Штанга'),
  exercise('standing-curl', 'Сгибание ног стоя', 'Бицепс бедра'),
  exercise('seated-curl', 'Сгибание ног сидя', 'Бицепс бедра'),
]);
assert(before(curlResults, 'Сгибание ног сидя', 'Румынская тяга'));
assert(before(curlResults, 'Сгибание ног стоя', 'Румынская тяга'));

const custom = exercise('custom', 'Моя тяга сверху', 'Спина', 'Блок', '', { is_custom: true });
const customResults = findExerciseReplacements(custom, [verticalPull, ...pullResults.map(result => result.exercise)]);
assert(customResults.length > 0, 'custom exercises with sparse metadata should participate');
assert(customResults.every(result => result.exercise.id !== custom.id));

const opaqueCustom = exercise('opaque-custom', 'Custom movement 42', verticalPull.muscle_group, verticalPull.equipment, '', {
  is_custom: true,
  similar_exercise_id: verticalPull.id,
  similarity_profile: buildExerciseSimilarityProfile(verticalPull),
});
const opaqueCustomResults = findExerciseReplacements(opaqueCustom, [
  exercise('opaque-candidate', `${verticalPull.name} 2`, verticalPull.muscle_group, verticalPull.equipment),
  exercise('opaque-row', `${verticalPull.name} seated`, verticalPull.muscle_group, 'РўСЂРµРЅР°Р¶С‘СЂ'),
  chestPress,
]);
assert(opaqueCustomResults.some(result => result.exercise.id === 'opaque-candidate'), 'saved analogue profile must classify an opaque custom name');
assert(!opaqueCustomResults.some(result => result.exercise.id === chestPress.id), 'explicit custom muscle group must still constrain replacements');
const customAsCandidate = findExerciseReplacements(verticalPull, [opaqueCustom, chestPress]);
assert(customAsCandidate.some(result => result.exercise.id === opaqueCustom.id), 'custom exercise must participate as a replacement candidate');

const duplicates = findExerciseReplacements(legPress, [
  exercise('duplicate-name', 'Жим ногами в тренажере', 'Квадрицепс'),
  ...legCandidates,
  exercise('hack-copy', 'Гакк-приседания', 'Квадрицепс'),
]);
assert(!names(duplicates).includes('Жим ногами в тренажере'), 'normalized current-name duplicate must be excluded');
assert.equal(names(duplicates).filter(name => name === 'Гакк-приседания').length, 1, 'duplicate candidates must be stable and unique');

const unrelated = findExerciseReplacements(chestPress, [
  exercise('calf', 'Подъём на носки стоя', 'Икры'),
  exercise('biceps', 'Сгибание рук с гантелями', 'Бицепс', 'Гантели'),
]);
assert.equal(unrelated.length, 0, 'unrelated exercises must stay below the threshold');

const plan = [
  { tempId: 'a', exercise: legPress, sets: 4, reps: 12, weight: 80, notes: 'keep', supersetId: 'pair-1' },
  { tempId: 'b', exercise: verticalPull, sets: 3, reps: 10, weight: 45, notes: '', supersetId: 'pair-1' },
];
const replacedPlan = plan.map(entry => entry.tempId === 'a' ? replaceExercisePreservingPlan(entry, legCandidates[4]) : entry);
assert.deepEqual(replacedPlan.map(entry => entry.tempId), ['a', 'b'], 'replacement must preserve exercise order');
assert.equal(replacedPlan[0].supersetId, 'pair-1', 'replacement must preserve any existing superset membership');
assert.equal(replacedPlan[0].sets, 4, 'replacement must preserve the plan structure');

const split = partitionCompletedExerciseSets([
  { id: 'set-1', completed: true, weight: 80 },
  { id: 'set-2', completed: false, weight: 80 },
]);
assert.deepEqual(split.completed.map(set => set.id), ['set-1'], 'completed sets must stay with the original exercise');
assert.deepEqual(split.remaining.map(set => set.id), ['set-2'], 'only remaining sets may move to the replacement');

const manualSearch = searchExercises([legPress, ...legCandidates], 'присед гакк');
assert.equal(manualSearch[0]?.exercise.name, 'Гакк-приседания', 'context search must remain available in replacement UI');

console.log('Exercise similarity checks passed, including custom analogue profiles.');
