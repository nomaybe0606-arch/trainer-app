import type { ExerciseVariationType, ExerciseVariationValue } from '../lib/types';
import { usePreferences } from '../lib/preferencesContext';

export default function ExerciseVariationHistory({ type, values = [] }: {
  type: ExerciseVariationType; values?: ExerciseVariationValue[];
}) {
  const { language } = usePreferences();
  if (type === 'none' || !values.length) return null;
  const grip = type === 'grip_width', english = language === 'en';
  const variants = (['narrow', 'medium', 'wide'] as const).filter(value => values.includes(value));
  if (!variants.length) return null;
  const names = english ? ['narrow', 'medium', 'wide'] : grip ? ['узкий', 'средний', 'широкий'] : ['узкая', 'средняя', 'широкая'];
  const title = english ? (grip ? 'Previous grip' : 'Previous stance') : (grip ? 'Хват в прошлый раз' : 'Постановка ног в прошлый раз');
  return <p data-no-translate data-variation-history className="mt-1 text-xs text-gray-400">
    {title}: {variants.map(value => names[['narrow', 'medium', 'wide'].indexOf(value)]).join(', ')}
  </p>;
}
