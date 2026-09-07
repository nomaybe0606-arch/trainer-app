import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildExerciseSimilarityProfile } from '../src/lib/exerciseSimilarity.ts';
import { normalizeExerciseSearchText, searchExerciseCatalog, searchExercises, tokenizeExerciseSearch } from '../src/lib/exerciseSearch.ts';
import { EXERCISE_EQUIPMENT_OPTIONS } from '../src/lib/types.ts';

const expansionPath = new URL('../supabase/migrations/20260812120000_expand_system_exercise_library.sql', import.meta.url);
const legacySeedPaths = [
  '../supabase/migrations/20260526000000_initial_schema.sql',
  '../supabase/migrations/20260710160000_add_glute_and_expanded_exercise_pool.sql',
  '../supabase/migrations/20260716131000_add_gravitron_exercises.sql',
  '../supabase/migrations/20260729120000_expand_standard_exercise_library_to_200.sql',
].map(path => new URL(path, import.meta.url));

const parseStructuredRows = text => [...text.matchAll(/\((\d+),\s*'([^'\r\n]+)'\)/g)]
  .map(match => {
    const fields = match[2].split('|');
    return { seedNo: Number(match[1]), fields };
  });

const parseUuidSeedNames = text => [...text.matchAll(/\(\s*'[0-9a-f-]{36}'(?:::\w+)?,\s*(?:NULL,\s*)?'([^']+)'/gi)]
  .map(match => match[1])
  .filter(name => !/^[0-9a-f-]{36}$/i.test(name));

const normalizeName = value => normalizeExerciseSearchText(value).replace(/\s+/g, '');
const expansionRows = parseStructuredRows(readFileSync(expansionPath, 'utf8'));
assert.equal(expansionRows.length, 94, 'the reviewed expansion must contain 94 rows');
assert.equal(new Set(expansionRows.map(row => row.seedNo)).size, expansionRows.length, 'seed numbers must be stable and unique');

const candidates = expansionRows.map(({ seedNo, fields }) => {
  assert.equal(fields.length, 9, `seed ${seedNo} must contain all 9 fields`);
  const [name, muscle_group, equipment, pattern, goal, safetyTags, variation_type, technique, aliases] = fields;
  [name, muscle_group, equipment, pattern, goal, safetyTags, variation_type, technique, aliases]
    .forEach((value, index) => assert(value.trim(), `seed ${seedNo} field ${index + 1} must not be empty`));
  assert(EXERCISE_EQUIPMENT_OPTIONS.includes(equipment), `seed ${seedNo} uses unsupported equipment: ${equipment}`);
  return {
    id: `candidate-${seedNo}`,
    trainer_id: '',
    name,
    muscle_group,
    category: muscle_group === 'Кардио' ? 'Кардио' : 'Силовое',
    equipment,
    variation_type,
    pattern,
    goal,
    notes: `${technique} Поисковые алиасы: ${aliases}`,
    is_custom: false,
    created_at: '',
    aliases: aliases.split('~'),
  };
});

const candidateNames = new Set();
candidates.forEach(candidate => {
  const normalized = normalizeName(candidate.name);
  assert(!candidateNames.has(normalized), `duplicate candidate name: ${candidate.name}`);
  candidateNames.add(normalized);
  const profile = buildExerciseSimilarityProfile(candidate);
  assert.notEqual(profile.movement, 'other', `movement was not classified: ${candidate.name}`);
  assert.notEqual(profile.muscle, 'unknown', `muscle group was not classified: ${candidate.name}`);
  assert.notEqual(profile.equipment, 'other', `equipment was not classified: ${candidate.name}`);
});

const existingNames = new Set();
legacySeedPaths.forEach(path => {
  const text = readFileSync(path, 'utf8');
  parseStructuredRows(text).forEach(row => existingNames.add(row.fields[0]));
  parseUuidSeedNames(text).forEach(name => existingNames.add(name));
});
assert.equal(existingNames.size, 200, 'legacy seed chain should describe 200 system exercises');

const normalizedExistingNames = new Map([...existingNames].map(name => [normalizeName(name), name]));
candidates.forEach(candidate => {
  [candidate.name, ...candidate.aliases].forEach(name => {
    const collision = normalizedExistingNames.get(normalizeName(name));
    assert(!collision, `candidate ${candidate.name} duplicates existing exercise ${collision}`);
  });
});

const reviewedNearDuplicatePairs = new Set([
  'Становая тяга с гирей::Становая тяга сумо',
  'Ягодичный мост «лягушка»::Ягодичный мост с гантелью',
  'Подъёмы на носки сидя в Смите::Подъёмы на носки сидя',
  'Подъёмы на носки сидя в Смите::Подъёмы на носки в Смите',
  'Подъёмы на носки сидя в Смите::Подъёмы носков сидя',
  'Эверсия стопы на нижнем блоке::Инверсия стопы на нижнем блоке',
  'Разведение гантелей лёжа::Жим гантелей лёжа',
  'Отжимания с ногами на возвышении::Отжимания от возвышения',
  'Тяга верхнего блока одной рукой::Тяга горизонтального блока одной рукой',
  'Тяга одной рукой в тренажёре::Тяга лэндмайн одной рукой',
  'Горизонтальная тяга с резинкой::Горизонтальная тяга',
  'Тяга прямыми руками с резинкой::Тяга прямыми руками на блоке',
  'Жим лэндмайн одной рукой::Жим одной рукой в кроссовере',
  'Жим лэндмайн одной рукой::Тяга лэндмайн одной рукой',
  'Внутренняя ротация плеча на блоке::Внешняя ротация плеча на блоке',
  'Байесовские сгибания рук на блоке::Сгибания рук на нижнем блоке',
  'Байесовские сгибания рук на блоке::Сгибания рук с канатом на блоке',
  'Паучьи сгибания со штангой::Сгибания рук со штангой',
  'Паучьи сгибания со штангой::Паучьи сгибания с гантелями',
  'Сгибания рук на скамье Скотта с блоком::Сгибания рук на скамье Скотта со штангой',
  'Сгибания рук на скамье Скотта с блоком::Сгибания рук на скамье Скотта с гантелью',
  'Обратные сгибания рук на блоке::Сгибания рук на нижнем блоке',
  'Обратные сгибания рук на блоке::Сгибания рук с канатом на блоке',
  'Обратные сгибания рук на блоке::Обратные сгибания рук со штангой',
  'Сгибания кистей со штангой::Сгибания рук со штангой',
]);

const tokenOverlap = (left, right) => {
  const leftTokens = [...new Set(tokenizeExerciseSearch(left).filter(token => token.length > 2))];
  const rightTokens = [...new Set(tokenizeExerciseSearch(right).filter(token => token.length > 2))];
  const shared = leftTokens.filter(token => rightTokens.includes(token)).length;
  return shared / Math.max(leftTokens.length, rightTokens.length, 1);
};

candidates.forEach(candidate => existingNames.forEach(existingName => {
  if (tokenOverlap(candidate.name, existingName) < 0.65) return;
  const pair = `${candidate.name}::${existingName}`;
  assert(reviewedNearDuplicatePairs.has(pair), `unreviewed near duplicate: ${pair}`);
}));

assert.equal(searchExercises(candidates, 'belt squat')[0]?.exercise.name, 'Приседания с поясом', 'English aliases must participate in search');
assert.equal(searchExercises(candidates, 'эспандер тяга')[0]?.exercise.equipment, 'Резинка', 'equipment aliases must participate in search');
assert.equal(searchExerciseCatalog(candidates, 'belt squat')[0]?.exercise.name, 'Приседания с поясом', 'catalog search must use reviewed English aliases');
assert.equal(searchExerciseCatalog(candidates, 'эспандер тяга')[0]?.exercise.equipment, 'Резинка', 'catalog search must use equipment aliases');

console.log('Exercise library expansion checks passed: 94 candidates, 200 existing exercises, no unreviewed duplicates.');
