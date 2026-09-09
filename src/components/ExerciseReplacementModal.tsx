import { ArrowRightLeft, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { exerciseReplacementTierLabel, findExerciseReplacements, searchExerciseReplacements, type ExerciseSimilarityTier } from '../lib/exerciseSimilarity';
import { searchExerciseCatalog } from '../lib/exerciseSearch';
import type { Exercise } from '../lib/types';
import BottomSheet from './BottomSheet';

interface Props {
  source: Exercise;
  candidates: Exercise[];
  onClose: () => void;
  onSelect: (exercise: Exercise) => void;
}

const TIER_ORDER: ExerciseSimilarityTier[] = ['direct', 'same_movement', 'close', 'fallback'];

export default function ExerciseReplacementModal({ source, candidates, onClose, onSelect }: Props) {
  const [query, setQuery] = useState('');
  const recommendations = useMemo(() => findExerciseReplacements(source, candidates), [candidates, source]);
  const searchResults = useMemo(() => query.trim()
    ? searchExerciseCatalog(candidates.filter(exercise => exercise.id !== source.id), query)
    : [], [candidates, query, source.id]);
  const manualResults = useMemo(() => searchResults.map(result => result.exercise), [searchResults]);
  const recommendedSearchResults = useMemo(() => query.trim()
    ? searchExerciseReplacements(source, candidates, query).slice(0, 6)
    : [], [candidates, query, source]);
  const generalSearchResults = useMemo(() => {
    const recommendedIds = new Set(recommendedSearchResults.map(item => item.exercise.id));
    return manualResults.filter(exercise => !recommendedIds.has(exercise.id));
  }, [manualResults, recommendedSearchResults]);

  return (
    <BottomSheet title={source.name} eyebrow="Заменить упражнение" onClose={onClose} tall headerContent={
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Найти другое упражнение" aria-label="Поиск замены" className="input-field pl-9 w-full" />
      </div>
    }>
          {query.trim() ? (
            <section className="py-2">
              {recommendedSearchResults.length > 0 && (
                <div className="mb-4">
                  <h3 className="text-xs font-semibold text-gray-500 mb-2">Рекомендуемые замены</h3>
                  {recommendedSearchResults.map(item => (
                    <button key={item.exercise.id} onClick={() => onSelect(item.exercise)} className="pressable w-full flex items-center gap-3 py-3 text-left border-b border-gray-50 last:border-0">
                      <span className="w-9 h-9 rounded-lg bg-primary-50 flex items-center justify-center shrink-0"><ArrowRightLeft className="w-4 h-4 text-primary-500" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-gray-900 truncate">{item.exercise.name}</span>
                        <span className="block text-xs text-gray-400 truncate">{item.reasons.join(' · ')}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {generalSearchResults.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-gray-500 mb-2">Все подходящие упражнения</h3>
                  {generalSearchResults.map(exercise => (
                    <button key={exercise.id} onClick={() => onSelect(exercise)} className="pressable w-full flex items-center gap-3 py-3 text-left border-b border-gray-50 last:border-0">
                      <span className="w-9 h-9 rounded-lg bg-gray-50 flex items-center justify-center shrink-0"><ArrowRightLeft className="w-4 h-4 text-primary-500" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-gray-900 truncate">{exercise.name}</span>
                        <span className="block text-xs text-gray-400 truncate">{exercise.muscle_group} · {exercise.equipment}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {manualResults.length === 0 && <p className="py-8 text-center text-sm text-gray-400">Ничего не найдено</p>}
            </section>
          ) : recommendations.length > 0 ? (
            TIER_ORDER.map(tier => {
              const items = recommendations.filter(item => item.tier === tier);
              if (items.length === 0) return null;
              return (
                <section key={tier} className="pt-4">
                  <h3 className="text-xs font-semibold text-gray-500 mb-1">{exerciseReplacementTierLabel[tier]}</h3>
                  {items.slice(0, tier === 'direct' ? 6 : 4).map(item => (
                    <button key={item.exercise.id} onClick={() => onSelect(item.exercise)} className="pressable w-full flex items-center gap-3 py-3 text-left border-b border-gray-50 last:border-0">
                      <span className="w-9 h-9 rounded-lg bg-primary-50 flex items-center justify-center shrink-0"><ArrowRightLeft className="w-4 h-4 text-primary-500" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-gray-900 truncate">{item.exercise.name}</span>
                        <span className="block text-xs text-gray-400 truncate">{item.reasons.join(' · ') || `${item.exercise.muscle_group} · ${item.exercise.equipment}`}</span>
                      </span>
                      <span className="text-[10px] text-gray-300 tabular-nums">{Math.round(item.score)}</span>
                    </button>
                  ))}
                </section>
              );
            })
          ) : (
            <div className="p-8 text-center">
              <p className="text-sm text-gray-500">Похожих упражнений пока не найдено.</p>
              <p className="text-xs text-gray-400 mt-1">Используйте поиск выше, чтобы выбрать вручную.</p>
            </div>
          )}
    </BottomSheet>
  );
}
