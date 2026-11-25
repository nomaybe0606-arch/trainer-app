import assert from 'node:assert/strict';
import { buildExerciseSimilarityProfile, findExerciseReplacements, searchExerciseReplacements } from '../src/lib/exerciseSimilarity.ts';
import { partitionCompletedExerciseSets, replaceExercisePreservingPlan } from '../src/lib/exerciseReplacement.ts';
import { searchExercises } from '../src/lib/exerciseSearch.ts';

const exercise = (id, name, muscle_group, equipment = 'Тренажёр', pattern = '', extra = {}) => ({
  id, trainer_id: '', name, muscle_group, category: muscle_group, equipment,
  variation_type: 'none', pattern, goal: '', notes: '', is_custom: false, created_at: '', ...extra,
});

const names = results => results.map(result => result.exercise.name);
const before = (results, first, second) => names(results).indexOf(first) < names(results).indexOf(second);
const assertMutualReplacement = (left, right, message) => {
  assert(findExerciseReplacements(left, [right]).some(result => result.exercise.id === right.id), `${message}: new/second candidate is missing`);
  assert(findExerciseReplacements(right, [left]).some(result => result.exercise.id === left.id), `${message}: old/first candidate is missing`);
};

const legPress = exercise('leg-press', 'Жим ногами в тренажёре', 'Квадрицепс');
const legCandidates = [
  exercise('deadlift', 'Становая тяга', 'Бицепс бедра', 'Штанга'),
  exercise('goblet', 'Кубковые приседания', 'Квадрицепс', 'Гантели'),
  exercise('smith', 'Приседания в Смите', 'Квадрицепс'),
  exercise('hack', 'Гакк-приседания', 'Квадрицепс'),
  exercise('single-leg', 'Жим ногами одной ногой', 'Квадрицепс'),
];
const legResults = findExerciseReplacements(legPress, legCandidates);
assert.equal(names(legResults)[0], 'Гакк-приседания', 'bilateral machine alternative should outrank unilateral leg press');
assert(before(legResults, 'Гакк-приседания', 'Кубковые приседания'), 'machine squat should rank before free-weight alternative');
assert(!names(legResults).includes('Становая тяга'), 'deadlift must not be a leg-press replacement');
assert.equal(legResults[0]?.tier, 'same_movement');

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
assert(names(curlResults).includes('Сгибание ног сидя'));
assert(names(curlResults).includes('Сгибание ног стоя'));
if (names(curlResults).includes('Румынская тяга')) {
  assert(before(curlResults, 'Сгибание ног сидя', 'Румынская тяга'));
  assert(before(curlResults, 'Сгибание ног стоя', 'Румынская тяга'));
}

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
  exercise('opaque-row', `${verticalPull.name} seated`, verticalPull.muscle_group, 'Тренажёр'),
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
assert.equal(replacedPlan[0].weight, 80, 'replacement must preserve manually entered weight');
assert.equal(replacedPlan[0].reps, 12, 'replacement must preserve manually entered repetitions');
const measuredPlan = { exercise: legPress, sets: 3, reps: 0, weight: 45.359237, weightUnit: 'lb', measurementType: 'time', durationSeconds: 90 };
const measuredReplacement = replaceExercisePreservingPlan(measuredPlan, legCandidates[4]);
assert.equal(measuredReplacement.weight, 45.359237, 'replacement must not convert or clear canonical manual weight');
assert.equal(measuredReplacement.weightUnit, 'lb', 'replacement must retain display unit');
assert.equal(measuredReplacement.durationSeconds, 90, 'replacement must retain manual seconds');
assert.equal(measuredReplacement.measurementType, 'time', 'replacement must retain measurement choice');

const split = partitionCompletedExerciseSets([
  { id: 'set-1', completed: true, weight: 80 },
  { id: 'set-2', completed: false, weight: 80 },
]);
assert.deepEqual(split.completed.map(set => set.id), ['set-1'], 'completed sets must stay with the original exercise');
assert.deepEqual(split.remaining.map(set => set.id), ['set-2'], 'only remaining sets may move to the replacement');

const manualSearch = searchExercises([legPress, ...legCandidates], 'присед гакк');
assert.equal(manualSearch[0]?.exercise.name, 'Гакк-приседания', 'context search must remain available in replacement UI');

const expansionPairs = [
  [exercise('old-horizontal-press', 'Bench Press', 'Chest', 'Barbell'), exercise('new-horizontal-press', 'Жим от груди в петлях TRX', 'Грудь', 'TRX', 'горизонтальный жим')],
  [exercise('old-horizontal-row', 'Barbell Rows', 'Back', 'Barbell'), exercise('new-horizontal-row', 'Горизонтальная тяга с резинкой', 'Спина', 'Резинка', 'горизонтальная тяга')],
  [exercise('old-vertical-pull', 'Lat Pulldown', 'Back', 'Cable'), exercise('new-vertical-pull', 'Тяга сверху с резинкой', 'Спина', 'Резинка', 'вертикальная тяга')],
  [exercise('old-squat', 'Squat', 'Quads', 'Barbell'), exercise('new-squat', 'Приседания с поясом', 'Квадрицепс', 'Тренажёр', 'приседание')],
  [exercise('old-hinge', 'Romanian Deadlift', 'Hamstrings', 'Barbell'), exercise('new-hinge', 'Становая тяга с гирей', 'Бицепс бедра', 'Гиря', 'тазодоминантное движение')],
  [exercise('old-unilateral-leg', 'Выпады назад', 'Квадрицепс', 'Гантели', 'выпад'), exercise('new-unilateral-leg', 'Спуск с платформы одной ногой', 'Квадрицепс', 'Без оборудования', 'выпад')],
  [exercise('old-glutes', 'Ягодичный мостик', 'Ягодичные', 'Без оборудования', 'мост'), exercise('new-glutes', 'Ягодичный мост лягушка', 'Ягодичные', 'Без оборудования', 'мост')],
  [exercise('old-abduction', 'Отведение ноги в сторону в кроссовере', 'Ягодичные', 'Блок', 'отведение'), exercise('new-abduction', 'Отведение ноги стоя с резинкой', 'Отводящие', 'Резинка', 'отведение')],
  [exercise('old-biceps', 'Bicep Curls', 'Biceps', 'Barbell'), exercise('new-biceps', 'Байесовские сгибания рук на блоке', 'Бицепс', 'Блок', 'сгибание рук')],
  [exercise('old-triceps', 'Tricep Pushdown', 'Triceps', 'Cable'), exercise('new-triceps', 'Разгибание руки с гантелью в наклоне', 'Трицепс', 'Гантели', 'разгибание рук')],
  [exercise('new-wrist-flexion', 'Сгибания кистей со штангой', 'Предплечья', 'Штанга', 'сгибание кистей'), exercise('new-wrist-flexion-2', 'Сгибания кистей с гантелями', 'Предплечья', 'Гантели', 'сгибание кистей')],
  [exercise('old-core-rotation', 'Дровосек на верхнем блоке', 'Пресс', 'Блок', 'ротация кора'), exercise('new-core-rotation', 'Горизонтальное вращение корпуса на блоке', 'Пресс', 'Блок', 'ротация кора')],
  [exercise('old-anti-rotation', 'Жим Паллофа стоя', 'Пресс', 'Блок', 'антиротация'), exercise('old-anti-rotation-2', 'Жим Паллофа на коленях', 'Пресс', 'Блок', 'антиротация')],
  [exercise('old-carry', 'Фермерская прогулка', 'Пресс', 'Гантели', 'перенос груза'), exercise('new-carry', 'Переноска чемодана', 'Пресс', 'Гантели', 'перенос груза')],
  [exercise('old-dumbbell-hinge', 'Румынская тяга с гантелями', 'Бицепс бедра', 'Гантели', 'тазодоминантное движение'), exercise('new-kettlebell-hinge', 'Становая тяга с гирей', 'Бицепс бедра', 'Гиря', 'тазодоминантное движение')],
  [exercise('old-cable-row', 'Тяга горизонтального блока к поясу', 'Спина', 'Блок', 'горизонтальная тяга'), exercise('new-band-row', 'Горизонтальная тяга с резинкой', 'Спина', 'Резинка', 'горизонтальная тяга')],
  [exercise('old-body-row', 'Австралийские подтягивания', 'Спина', 'Без оборудования', 'горизонтальная тяга'), exercise('new-trx-row', 'Горизонтальная тяга в петлях TRX', 'Спина', 'TRX', 'горизонтальная тяга')],
];
expansionPairs.forEach(([left, right], index) => assertMutualReplacement(left, right, `expansion family ${index + 1}`));

const coreMismatch = findExerciseReplacements(
  exercise('anti-rotation-source', 'Жим Паллофа стоя', 'Пресс', 'Блок', 'антиротация'),
  [exercise('crunch-candidate', 'Скручивания на полу', 'Пресс', 'Без оборудования', 'сгибание корпуса')],
);
assert.equal(coreMismatch.length, 0, 'core flexion must not be treated as a Pallof press replacement');

let phase1ScenarioCount = 0;
const phase1Scenario = callback => {
  callback();
  phase1ScenarioCount += 1;
};

phase1Scenario(() => {
  const source = exercise('wide-pulldown', 'Тяга верхнего блока широким прямым хватом', 'Спина', 'Блок', 'вертикальная тяга');
  const candidates = [
    exercise('wide-machine', 'Вертикальная тяга в тренажёре широким прямым хватом', 'Спина', 'Тренажёр', 'вертикальная тяга'),
    exercise('neutral-pulldown', 'Тяга верхнего блока нейтральным хватом', 'Спина', 'Блок', 'вертикальная тяга'),
    exercise('reverse-pulldown', 'Тяга верхнего блока обратным хватом', 'Спина', 'Блок', 'вертикальная тяга'),
    exercise('assisted-wide', 'Подтягивания в гравитроне широким прямым хватом', 'Спина', 'Гравитрон', 'вертикальная тяга'),
    exercise('straight-arm', 'Тяга прямыми руками на блоке', 'Спина', 'Блок', 'вертикальная тяга'),
  ];
  const ranked = findExerciseReplacements(source, candidates);
  assert.equal(ranked[0]?.exercise.id, 'wide-machine');
  assert.equal(ranked.find(item => item.exercise.id === 'neutral-pulldown')?.tier, 'same_movement');
  assert.equal(ranked.find(item => item.exercise.id === 'reverse-pulldown')?.tier, 'same_movement');
  assert.notEqual(ranked.find(item => item.exercise.id === 'straight-arm')?.tier, 'direct');
});

phase1Scenario(() => {
  const source = exercise('supported-row', 'Тяга горизонтального блока с упором грудью', 'Спина', 'Блок', 'горизонтальная тяга');
  const ranked = findExerciseReplacements(source, [
    exercise('supported-t-row', 'Тяга Т-грифа с упором грудью', 'Спина', 'Тренажёр', 'горизонтальная тяга'),
    exercise('regular-row', 'Горизонтальная тяга блока', 'Спина', 'Блок', 'горизонтальная тяга'),
    exercise('one-arm-row', 'Горизонтальная тяга одной рукой', 'Спина', 'Блок', 'горизонтальная тяга'),
    exercise('vertical-pull', 'Тяга верхнего блока', 'Спина', 'Блок', 'вертикальная тяга'),
  ]);
  assert.equal(ranked[0]?.exercise.id, 'supported-t-row');
  assert.equal(ranked[0]?.tier, 'direct');
  assert.equal(ranked.find(item => item.exercise.id === 'vertical-pull')?.tier, 'close');
});

phase1Scenario(() => {
  const source = exercise('bilateral-leg-press', 'Жим ногами горизонтальный', 'Квадрицепс', 'Тренажёр', 'приседание');
  const ranked = findExerciseReplacements(source, [
    exercise('bilateral-leg-press-2', 'Жим ногами в другом тренажёре', 'Квадрицепс', 'Тренажёр', 'приседание'),
    exercise('single-leg-press', 'Жим ногами одной ногой', 'Квадрицепс', 'Тренажёр', 'приседание'),
    exercise('hack-squat', 'Гакк-приседания', 'Квадрицепс', 'Тренажёр', 'приседание'),
    exercise('pendulum-squat', 'Маятниковые приседания', 'Квадрицепс', 'Тренажёр', 'приседание'),
    exercise('leg-extension', 'Разгибания ног в тренажёре', 'Квадрицепс', 'Тренажёр', 'разгибание ног'),
  ]);
  assert.equal(ranked[0]?.exercise.id, 'bilateral-leg-press-2');
  assert.equal(ranked[0]?.tier, 'direct');
  assert.equal(ranked.find(item => item.exercise.id === 'single-leg-press')?.tier, 'same_movement');
  assert.equal(ranked.find(item => item.exercise.id === 'hack-squat')?.tier, 'same_movement');
  assert.equal(ranked.find(item => item.exercise.id === 'leg-extension')?.tier, 'close');
});

phase1Scenario(() => {
  const source = exercise('machine-extension', 'Разгибания ног в тренажёре', 'Квадрицепс', 'Тренажёр', 'разгибание ног');
  const ranked = findExerciseReplacements(source, [
    exercise('machine-extension-2', 'Разгибания ног в другом тренажёре', 'Квадрицепс', 'Тренажёр', 'разгибание ног'),
    exercise('single-extension', 'Разгибание одной ноги в тренажёре', 'Квадрицепс', 'Тренажёр', 'разгибание ног'),
    exercise('reverse-nordic', 'Обратные нордические разгибания', 'Квадрицепс', 'Без оборудования', 'разгибание ног'),
  ]);
  assert.equal(ranked[0]?.exercise.id, 'machine-extension-2');
  assert.equal(ranked[0]?.tier, 'direct');
  assert.equal(ranked.find(item => item.exercise.id === 'single-extension')?.tier, 'same_movement');
  assert.equal(ranked.find(item => item.exercise.id === 'reverse-nordic')?.tier, 'close');
});

phase1Scenario(() => {
  const source = exercise('flat-press', 'Жим в тренажёре на грудь', 'Грудь', 'Тренажёр', 'горизонтальный жим');
  const ranked = findExerciseReplacements(source, [
    exercise('hammer-press', 'Жим в хаммере на грудь', 'Грудь', 'Тренажёр', 'горизонтальный жим'),
    exercise('incline-press', 'Жим в тренажёре на наклонной скамье', 'Грудь', 'Тренажёр', 'горизонтальный жим'),
    exercise('single-press', 'Жим одной рукой в тренажёре на грудь', 'Грудь', 'Тренажёр', 'горизонтальный жим'),
  ]);
  assert.equal(ranked[0]?.exercise.id, 'hammer-press');
  assert.equal(ranked[0]?.tier, 'direct');
  assert.equal(ranked.find(item => item.exercise.id === 'incline-press')?.tier, 'same_movement');
  assert.equal(ranked.find(item => item.exercise.id === 'single-press')?.tier, 'same_movement');
});

phase1Scenario(() => {
  const source = exercise('machine-shoulder', 'Жим в тренажёре на плечи', 'Плечи', 'Тренажёр', 'жим');
  assert.equal(buildExerciseSimilarityProfile(source).movement, 'vertical_push');
  const chestMachine = exercise('chest-machine', 'Жим в тренажёре на грудь', 'Грудь', 'Тренажёр', 'жим');
  const ranked = findExerciseReplacements(source, [
    exercise('db-shoulder', 'Жим гантелей сидя', 'Плечи', 'Гантели', 'жим'),
    exercise('machine-shoulder-2', 'Жим в другом тренажёре на плечи', 'Плечи', 'Тренажёр', 'жим'),
    chestMachine,
    exercise('pike', 'Отжимания уголком', 'Плечи', 'Без оборудования', 'вертикальный жим'),
    exercise('scapular', 'Лопаточные отжимания', 'Плечи', 'Без оборудования', 'контроль лопаток'),
  ]);
  assert.equal(ranked[0]?.exercise.id, 'machine-shoulder-2');
  assert.equal(ranked[0]?.tier, 'direct');
  assert(!['chest-machine', 'scapular'].includes(ranked[0]?.exercise.id));
  assert.equal(buildExerciseSimilarityProfile(chestMachine).movement, 'horizontal_push');
});

phase1Scenario(() => {
  const source = exercise('seated-curl-source', 'Сгибания ног сидя', 'Бицепс бедра', 'Тренажёр', 'сгибание ног');
  const ranked = findExerciseReplacements(source, [
    exercise('seated-curl-2', 'Сгибания ног сидя в другом тренажёре', 'Бицепс бедра', 'Тренажёр', 'сгибание ног'),
    exercise('lying-curl', 'Сгибания ног лёжа', 'Бицепс бедра', 'Тренажёр', 'сгибание ног'),
    exercise('standing-curl', 'Сгибание ноги стоя в тренажёре', 'Бицепс бедра', 'Тренажёр', 'сгибание ног'),
  ]);
  assert.equal(ranked[0]?.exercise.id, 'seated-curl-2');
  assert.equal(ranked.find(item => item.exercise.id === 'lying-curl')?.tier, 'same_movement');
  assert.equal(ranked.find(item => item.exercise.id === 'standing-curl')?.tier, 'same_movement');
});

phase1Scenario(() => {
  const source = exercise('bilateral-rdl', 'Румынская тяга с гантелями', 'Бицепс бедра', 'Гантели', 'тазодоминантное движение');
  const ranked = findExerciseReplacements(source, [
    exercise('bilateral-rdl-2', 'Румынская тяга со штангой', 'Бицепс бедра', 'Штанга', 'тазодоминантное движение'),
    exercise('single-rdl', 'Румынская тяга на одной ноге', 'Бицепс бедра', 'Гантели', 'тазодоминантное движение'),
    exercise('good-morning', 'Гудморнинг со штангой', 'Бицепс бедра', 'Штанга', 'тазодоминантное движение'),
    exercise('hyperextension', 'Гиперэкстензия под углом 45°', 'Бицепс бедра', 'Тренажёр', 'тазодоминантное движение'),
  ]);
  assert.equal(ranked[0]?.exercise.id, 'bilateral-rdl-2');
  assert.equal(ranked[0]?.tier, 'direct');
  assert.equal(ranked.find(item => item.exercise.id === 'single-rdl')?.tier, 'same_movement');
  assert.equal(ranked.find(item => item.exercise.id === 'good-morning')?.tier, 'same_movement');
  assert.equal(ranked.find(item => item.exercise.id === 'hyperextension')?.tier, 'close');
});

phase1Scenario(() => {
  const analogue = exercise('canonical-analogue', 'Тяга верхнего блока', 'Спина', 'Блок', 'вертикальная тяга');
  const source = exercise('custom-explicit', 'Моя спина 42', 'Спина', 'Блок', '', {
    is_custom: true,
    similar_exercise_id: analogue.id,
    similarity_profile: buildExerciseSimilarityProfile(analogue),
  });
  const ranked = findExerciseReplacements(source, [
    analogue,
    exercise('other-pulldown', 'Вертикальная тяга в тренажёре', 'Спина', 'Тренажёр', 'вертикальная тяга'),
  ]);
  assert.equal(ranked[0]?.exercise.id, analogue.id);
  assert.equal(ranked[0]?.tier, 'direct');
});

phase1Scenario(() => {
  const candidates = [
    exercise('pullup-prefix', '\u041f\u043e\u0434\u0442\u044f\u0433\u0438\u0432\u0430\u043d\u0438\u044f', '\u0421\u043f\u0438\u043d\u0430', '\u0411\u0435\u0437 \u043e\u0431\u043e\u0440\u0443\u0434\u043e\u0432\u0430\u043d\u0438\u044f'),
    exercise('neutral-pullup-prefix', '\u041f\u043e\u0434\u0442\u044f\u0433\u0438\u0432\u0430\u043d\u0438\u044f \u043d\u0435\u0439\u0442\u0440\u0430\u043b\u044c\u043d\u044b\u043c \u0445\u0432\u0430\u0442\u043e\u043c', '\u0421\u043f\u0438\u043d\u0430', '\u0411\u0435\u0437 \u043e\u0431\u043e\u0440\u0443\u0434\u043e\u0432\u0430\u043d\u0438\u044f'),
    exercise('assisted-prefix', '\u041f\u043e\u0434\u0442\u044f\u0433\u0438\u0432\u0430\u043d\u0438\u044f \u0432 \u0433\u0440\u0430\u0432\u0438\u0442\u0440\u043e\u043d\u0435', '\u0421\u043f\u0438\u043d\u0430', '\u0413\u0440\u0430\u0432\u0438\u0442\u0440\u043e\u043d'),
    exercise('pullover-prefix', '\u041f\u0443\u043b\u043e\u0432\u0435\u0440', '\u0421\u043f\u0438\u043d\u0430', '\u0413\u0430\u043d\u0442\u0435\u043b\u0438'),
  ];
  for (const query of ['\u043f', '\u043f\u043e', '\u043f\u043e\u0434', '\u043f\u043e\u0434\u0442']) {
    const ranked = searchExerciseReplacements(verticalPull, candidates, query);
    assert.ok(ranked.slice(0, 3).some(item => item.exercise.id.includes('pullup') || item.exercise.id === 'assisted-prefix'));
    assert.ok(ranked.every((item, index) => index === 0 || ranked[index - 1].tier === item.tier || ranked[index - 1].tier !== 'fallback'));
  }
});

console.log(`Exercise similarity checks passed, including ${phase1ScenarioCount} Phase 1 replacement families.`);
