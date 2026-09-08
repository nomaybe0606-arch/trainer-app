import assert from 'node:assert/strict';
import { searchExerciseCatalog } from '../src/lib/exerciseSearch.ts';

const exercise = (name, muscle_group, equipment, pattern, options = {}) => ({
  id: options.id ?? name,
  trainer_id: options.is_custom ? 'trainer-1' : '',
  name,
  muscle_group,
  category: muscle_group,
  equipment,
  variation_type: 'none',
  pattern,
  goal: options.goal ?? '',
  notes: options.notes ?? '',
  is_custom: options.is_custom ?? false,
  is_archived: options.is_archived ?? false,
  created_at: '',
});

const exercises = [
  exercise('Жим ногами', 'Квадрицепс', 'Тренажёр', 'жим'),
  exercise('Жим ногами в тренажёре', 'Квадрицепс', 'Тренажёр', 'жим'),
  exercise('Жим ногами в блочном тренажёре', 'Квадрицепс', 'Блок', 'жим'),
  exercise('Жим ногами сидя', 'Квадрицепс', 'Тренажёр', 'жим'),
  exercise('Жим платформы ногами', 'Квадрицепс', 'Тренажёр', 'жим'),
  exercise('Жим в тренажёре на грудь', 'Грудь', 'Тренажёр', 'жим'),
  exercise('Жим гантелей сидя', 'Плечи', 'Гантели', 'жим'),
  exercise('Разгибание ног', 'Квадрицепс', 'Тренажёр', 'разгибание'),
  exercise('Сгибание ног лёжа', 'Бицепс бедра', 'Тренажёр', 'сгибание'),
  exercise('Подъём на носки стоя', 'Икры', 'Тренажёр', 'подъём'),
  exercise('Ягодичный мост', 'Ягодичные', 'Без оборудования', 'мост'),
  exercise('Подъём таза со штангой', 'Ягодичные', 'Штанга', 'мост'),
  exercise('Тяга верхнего блока', 'Спина', 'Блок', 'тяга'),
  exercise('Горизонтальная тяга нижнего блока', 'Спина', 'Блок', 'тяга'),
  exercise('Сведение рук в тренажёре бабочка', 'Грудь', 'Тренажёр', 'сведение'),
  exercise('Гиперэкстензия', 'Спина', 'Без оборудования', 'разгибание'),
  exercise('Приседания в машине Смита', 'Квадрицепс', 'Тренажёр', 'присед'),
  exercise('Архивный жим ногами', 'Квадрицепс', 'Тренажёр', 'жим', { is_archived: true }),
];

const results = (query, source = exercises) => searchExerciseCatalog(source, query);
const names = (query, source = exercises) => results(query, source).map(result => result.exercise.name);
let scenarioCount = 0;
const scenario = callback => {
  callback();
  scenarioCount += 1;
};

scenario(() => assert.equal(names('жим ногами')[0], 'Жим ногами'));
scenario(() => assert.equal(names('  ЖИМ,   НОГАМИ!! ')[0], 'Жим ногами'));
scenario(() => assert.ok(names('жим ног').slice(0, 5).every(name => /ног|платформ/i.test(name))));
scenario(() => assert.ok(names('жим но').slice(0, 4).every(name => /ног/i.test(name))));
scenario(() => assert.equal(names('ногами жим')[0], 'Жим ногами'));
scenario(() => assert.equal(names('жым ногами')[0], 'Жим ногами'));
scenario(() => assert.ok(names('жым ног').slice(0, 4).every(name => /ног|платформ/i.test(name))));
scenario(() => assert.ok(names('жим нагани').slice(0, 4).some(name => name === 'Жим ногами')));
scenario(() => assert.equal(names('разг ног')[0], 'Разгибание ног'));
scenario(() => assert.equal(names('сгиб ног')[0], 'Сгибание ног лёжа'));
scenario(() => assert.equal(names('гор тяга')[0], 'Горизонтальная тяга нижнего блока'));
scenario(() => assert.equal(names('верт тяга')[0], 'Тяга верхнего блока'));
scenario(() => assert.equal(names('жим гант')[0], 'Жим гантелей сидя'));
scenario(() => assert.equal(names('гипер')[0], 'Гиперэкстензия'));
scenario(() => assert.equal(names('гиперекстензия')[0], 'Гиперэкстензия'));
scenario(() => assert.equal(names('smith')[0], 'Приседания в машине Смита'));
scenario(() => assert.equal(names('смит')[0], 'Приседания в машине Смита'));
scenario(() => assert.equal(names('тяга верх блок')[0], 'Тяга верхнего блока'));
scenario(() => assert.equal(names('верхняя тяга')[0], 'Тяга верхнего блока'));
scenario(() => assert.equal(names('верхний блок')[0], 'Тяга верхнего блока'));
scenario(() => assert.equal(names('разгебание ног')[0], 'Разгибание ног'));
scenario(() => assert.equal(names('гиперэкстенззия')[0], 'Гиперэкстензия'));
scenario(() => assert.equal(names('жми ногами')[0], 'Жим ногами'));
scenario(() => assert.equal(names('гиперэкстезия')[0], 'Гиперэкстензия'));
scenario(() => assert.equal(names('жим ногами в тренажере')[0], 'Жим ногами в тренажёре'));
scenario(() => assert.equal(names('блочный жим')[0], 'Жим ногами в блочном тренажёре'));
scenario(() => assert.equal(names('разгибание голени')[0], 'Разгибание ног'));
scenario(() => assert.ok(names('голень').slice(0, 4).some(name => /носки|разгибание ног/i.test(name))));
scenario(() => assert.equal(names('ягодичный мост')[0], 'Ягодичный мост'));
scenario(() => assert.ok(names('ягодичный мост').includes('Подъём таза со штангой')));
scenario(() => assert.equal(names('подъем таза')[0], 'Подъём таза со штангой'));
scenario(() => assert.deepEqual(names('жим неизвестное'), []));
scenario(() => assert.ok(!names('жим ногами').slice(0, 4).includes('Жим в тренажёре на грудь')));
scenario(() => assert.ok(names('жим ногами').indexOf('Жим ногами') < names('жим ногами').indexOf('Жим платформы ногами')));
scenario(() => assert.deepEqual(names(''), exercises.filter(item => !item.is_archived).map(item => item.name)));
scenario(() => assert.ok(!names('архивный жим').includes('Архивный жим ногами')));

const hiddenExerciseId = 'Жим ногами';
const visibleExercises = exercises.filter(item => item.id !== hiddenExerciseId);
scenario(() => assert.ok(!names('жим ногами', visibleExercises).includes('Жим ногами')));

const sameNameExercises = [
  exercise('Тяга блока', 'Спина', 'Блок', 'тяга', { id: 'global' }),
  exercise('Тяга блока', 'Спина', 'Блок', 'тяга', { id: 'custom', is_custom: true }),
];
scenario(() => assert.equal(results('тяга блока', sameNameExercises)[0].exercise.id, 'custom'));
scenario(() => assert.ok(names('присед').includes('Приседания в машине Смита')));
scenario(() => assert.deepEqual(names('абракадабра'), []));

const legPressTypingSequence = ['жим', 'жим ', 'жим н', 'жим но', 'жим ног', 'жим ногами'];
scenario(() => {
  for (const query of legPressTypingSequence) {
    assert.ok(names(query).length > 0, `incremental query "${query}" must keep useful results`);
    assert.ok(names(query).includes('Жим ногами'), `incremental query "${query}" must retain Жим ногами`);
  }
});
scenario(() => {
  for (const query of ['жим н', 'жим но', 'жим ног', 'жим ногами']) {
    assert.equal(names(query)[0], 'Жим ногами', `"${query}" must rank Жим ногами first`);
  }
});
scenario(() => assert.ok(names('разг н').includes('Разгибание ног')));
scenario(() => assert.equal(names('разг ног')[0], 'Разгибание ног'));
scenario(() => assert.ok(names('жим г').includes('Жим гантелей сидя')));
scenario(() => assert.equal(names('жим ган')[0], 'Жим гантелей сидя'));
scenario(() => assert.ok(names('верт т').includes('Тяга верхнего блока')));
scenario(() => assert.equal(names('верт тя')[0], 'Тяга верхнего блока'));
scenario(() => assert.ok(names('жым н').includes('Жим ногами')));
scenario(() => assert.ok(names('жим ногм').includes('Жим ногами')));
scenario(() => assert.ok(names('жим ногамм').includes('Жим ногами')));
scenario(() => assert.deepEqual(names('фывапролдж'), []));
scenario(() => assert.ok(names('\u0436').some(name => name.startsWith('\u0416\u0438\u043c'))));
scenario(() => assert.ok(names('\u0436\u0438').some(name => name.startsWith('\u0416\u0438\u043c'))));
scenario(() => assert.ok(names('\u043f').some(name => name.startsWith('\u041f\u043e\u0434'))));
scenario(() => assert.ok(names('\u043f\u043e').some(name => name.startsWith('\u041f\u043e\u0434'))));
scenario(() => assert.ok(!names('жим н')[0]?.includes('грудь')));

console.log(`Exercise search checks passed: ${scenarioCount} scenarios`);
