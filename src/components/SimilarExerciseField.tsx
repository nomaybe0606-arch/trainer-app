import { ExerciseMediaRow } from './ExerciseMediaRow';
import { Check, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { normalizeExerciseSearchText, searchExercises, searchExerciseCatalog, tokenizeExerciseSearch } from '../lib/exerciseSearch';
import { usePreferences } from '../lib/preferencesContext';
import type { Exercise, ExerciseSimilarityProfile } from '../lib/types';

interface SimilarExerciseFieldProps {
  exerciseName: string;
  exercises: Exercise[];
  selectedId: string | null;
  selectedProfile: ExerciseSimilarityProfile | null;
  onChange: (exercise: Exercise | null) => void;
}

const automaticSuggestion = (exercises: Exercise[], name: string) => {
  const tokens = tokenizeExerciseSearch(name);
  if (tokens.length < 2) return null;
  const results = searchExercises(exercises, name);
  const first = results[0];
  if (!first || first.relevanceScore < 18) return null;
  const secondScore = results[1]?.relevanceScore ?? 0;
  if (first.relevanceScore - secondScore < 3 && first.relevanceScore < 30) return null;
  return first.exercise;
};

export default function SimilarExerciseField({
  exerciseName,
  exercises,
  selectedId,
  selectedProfile,
  onChange,
}: SimilarExerciseFieldProps) {
  const { t } = usePreferences();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selectedExercise = exercises.find(exercise => exercise.id === selectedId) ?? null;
  const selectedName = selectedExercise?.name ?? selectedProfile?.sourceExerciseName ?? '';
  const suggestion = useMemo(
    () => selectedName ? null : automaticSuggestion(exercises, exerciseName),
    [exerciseName, exercises, selectedName],
  );
  const results = useMemo(
    () => searchExerciseCatalog(exercises, query).slice(0, 30),
    [exercises, query],
  );

  const choose = (exercise: Exercise) => {
    onChange(exercise);
    setOpen(false);
    setQuery('');
  };

  return (
    <div>
      <label className="text-[10px] text-gray-400 uppercase tracking-wider">
        Похоже на <span className="text-gray-300">(необязательно)</span>
      </label>

      {selectedName ? (
        <div className="mt-0.5 flex min-h-11 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2">
          <Check className="h-4 w-4 shrink-0 text-primary-500" />
          <span className="min-w-0 flex-1 truncate text-sm text-gray-700">{selectedName}</span>
          <button type="button" onClick={() => setOpen(true)} className="pressable text-xs font-medium text-primary-600">Изменить</button>
          <button type="button" onClick={() => onChange(null)} className="pressable-icon rounded-md p-1 text-gray-400" aria-label="Очистить похожее упражнение">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="pressable mt-0.5 flex min-h-11 w-full items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-sm text-gray-500">
          <Search className="h-4 w-4 shrink-0" />
          Найти похожее стандартное упражнение
        </button>
      )}

      {!selectedName && suggestion && (
        <div className="mt-2 flex items-center gap-2 rounded-lg bg-primary-50 px-3 py-2 text-xs">
          <span className="min-w-0 flex-1 truncate text-primary-700">{t('Возможно')}: {suggestion.name}</span>
          <button type="button" onClick={() => choose(suggestion)} className="pressable shrink-0 font-semibold text-primary-700">Использовать</button>
        </div>
      )}
      {!selectedName && (
        <p className="mt-1.5 text-[11px] leading-4 text-gray-400">
          Поможет CoachMode точнее предлагать это упражнение при заменах. Можно оставить пустым.
        </p>
      )}

      {open && (
        <div className="mt-2 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-gray-100 px-3">
            <Search className="h-4 w-4 shrink-0 text-gray-400" />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Поиск по стандартной библиотеке"
              className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-gray-800 outline-none"
              autoFocus
            />
            <button type="button" onClick={() => { setOpen(false); setQuery(''); }} className="pressable-icon rounded-md p-1 text-gray-400" aria-label="Закрыть поиск">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto overscroll-contain">
            {results.map(({ exercise }) => (
              <ExerciseMediaRow key={exercise.id} exercise={exercise} action="choose" onSelect={()=>choose(exercise)}><span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-gray-800">{exercise.name}</span>
                <span className="block truncate text-xs text-gray-400">{exercise.muscle_group} · {exercise.equipment}</span>
              </span></ExerciseMediaRow>
            ))}
            {normalizeExerciseSearchText(query) && results.length === 0 && (
              <p className="px-3 py-4 text-center text-xs text-gray-400">Ничего не найдено</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
