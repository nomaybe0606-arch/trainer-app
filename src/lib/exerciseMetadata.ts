import type { Exercise } from './types';

const includesAny = (value: string, fragments: string[]) =>
  fragments.some(fragment => value.includes(fragment));

export function inferExercisePattern(
  name: string,
  muscleGroup: string,
  fallback = ''
) {
  const value = `${name} ${muscleGroup}`.toLowerCase();

  if (includesAny(value, ['присед', 'жим ногами', 'гакк'])) return 'приседание';
  if (includesAny(value, ['станов', 'румын', 'наклон', 'гудморнинг', 'сгибание таза'])) return 'наклон';
  if (includesAny(value, ['выпад', 'сплит-присед', 'зашагив'])) return 'выпад';
  if (includesAny(value, ['ягодичн', 'мост', 'хип-траст'])) return 'мост';
  if (includesAny(value, ['подтяг', 'тяга', 'пуловер'])) return 'тяга';
  if (includesAny(value, ['жим', 'отжим'])) return 'жим';
  if (includesAny(value, ['сгибан'])) return 'сгибание';
  if (includesAny(value, ['разгибан'])) return 'разгибание';
  if (includesAny(value, ['развед', 'махи', 'обратная бабочка'])) return 'разведение';
  if (includesAny(value, ['сведен', 'бабочка', 'кроссовер'])) return 'сведение';
  if (includesAny(value, ['отведен'])) return 'отведение';
  if (includesAny(value, ['приведен'])) return 'приведение';
  if (includesAny(value, ['скручив', 'кранч'])) return 'скручивание';
  if (includesAny(value, ['планк', 'удержан', 'стульчик'])) return 'стабилизация';
  if (includesAny(value, ['ходьб', 'бег', 'эллип', 'велотренаж', 'греб'])) return 'кардио';
  if (includesAny(value, ['подъём', 'подъем'])) return 'подъём';

  return fallback || 'прочее';
}

export const exerciseOwnerLabel = (exercise: Pick<Exercise, 'is_custom'>) =>
  exercise.is_custom ? 'Мои' : null;
