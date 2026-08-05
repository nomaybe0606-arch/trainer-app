import assert from 'node:assert/strict';
import { searchExercises } from '../src/lib/exerciseSearch.ts';

const exercise = (name, muscle_group, equipment, pattern, goal = '') => ({
  id: name,
  name,
  muscle_group,
  equipment,
  pattern,
  goal,
  notes: '',
});

const exercises = [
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
];

const names = query => searchExercises(exercises, query).map(result => result.exercise.name);

const legPressResults = names('жим ногами в тренажере');
assert.equal(legPressResults[0], 'Жим ногами в тренажёре');
assert.ok(legPressResults.slice(0, 4).every(name => /ног|платформ/i.test(name)));
assert.ok(legPressResults.indexOf('Жим в тренажёре на грудь') > legPressResults.indexOf('Жим ногами сидя'));

assert.deepEqual(
  [...names('тренажере ногами жим').slice(0, 4)].sort(),
  [...legPressResults.slice(0, 4)].sort(),
);
assert.ok(names('жим ногами тренажре').slice(0, 4).includes('Жим ногами в тренажёре'));
assert.equal(names('блочный жим')[0], 'Жим ногами в блочном тренажёре');
assert.equal(names('разгибание голени')[0], 'Разгибание ног');
assert.ok(names('голень').slice(0, 3).some(name => /носки|разгибание ног/i.test(name)));
assert.equal(names('ягодичный мост')[0], 'Ягодичный мост');
assert.ok(names('ягодичный мост').includes('Подъём таза со штангой'));
assert.equal(names('подъем таза')[0], 'Подъём таза со штангой');
assert.equal(names('верхняя тяга')[0], 'Тяга верхнего блока');
assert.deepEqual(names('жим неизвестное'), []);

const requiredQueries = [
  'жим',
  'жим ногами',
  'жим ногами в тренажере',
  'жим в тренажере',
  'блочный жим',
  'разгибание ног',
  'разгибание голени',
  'голень',
  'икры',
  'ягодичный мост',
  'подъем таза',
  'тяга верхнего блока',
  'верхняя тяга',
  'тренажере ногами жим',
  'жим ногами тренажре',
];

requiredQueries.forEach(query => assert.ok(names(query).length > 0, `No results for: ${query}`));
console.log(`Exercise search checks passed: ${requiredQueries.length + 10} scenarios`);
