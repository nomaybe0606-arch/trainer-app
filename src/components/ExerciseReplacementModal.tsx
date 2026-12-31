import { ExerciseMediaRow } from './ExerciseMediaRow';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { exerciseReplacementTierLabel, findExerciseReplacements, searchExerciseReplacements, type ExerciseSimilarityTier } from '../lib/exerciseSimilarity';
import { searchExerciseCatalog } from '../lib/exerciseSearch';
import { useCatalogFilters, matchCatalogFilters, equipmentLabels } from '../lib/catalogFilters';
import { useFavoriteExercises } from '../lib/hooks';
import { getTrainerId } from '../lib/supabase';
import { CatalogPickerFilters, CatalogRows } from './CatalogPickerFilters';
import CatalogPickerControls from './CatalogPickerControls';
import { useVisualViewportStyle } from '../lib/useVisualViewportStyle';
import type { Exercise } from '../lib/types';
import BottomSheet from './BottomSheet';
import CatalogLoadNotice from './CatalogLoadNotice';
import type { CatalogLoadState } from '../lib/catalogLoadState';

interface Props {
  source: Exercise;
  candidates: Exercise[];
  catalogState?: CatalogLoadState;
  retryCatalog?: () => void;
  onClose: () => void;
  onSelect: (exercise: Exercise) => void;
}

const TIER_ORDER: ExerciseSimilarityTier[] = ['direct', 'same_movement', 'close', 'fallback'];

export default function ExerciseReplacementModal({ source, candidates, onClose, onSelect, catalogState='ready', retryCatalog }: Props) {
  const [query, setQuery] = useState('');
  const pickerViewport=useVisualViewportStyle();
  const [muscle, setMuscle] = useState('all');
  const catalogFilters = useCatalogFilters(getTrainerId());
  const { favoriteIds } = useFavoriteExercises();
  const filteredCandidates=useMemo(()=>candidates.filter(exercise=>(muscle==='all'||exercise.muscle_group===muscle)&&matchCatalogFilters(exercise,catalogFilters.equipment,catalogFilters.scope,favoriteIds,catalogFilters.recentIds)),[candidates,muscle,catalogFilters.equipment,catalogFilters.scope,catalogFilters.recentIds,favoriteIds]);
  const muscles=useMemo(()=>[...new Set(candidates.map(exercise=>exercise.muscle_group))].sort(),[candidates]);
  const route=useMemo(()=>filteredCandidates.filter(exercise=>source.catalog_meta?.replacementIds?.includes(exercise.id)),[filteredCandidates,source.catalog_meta]);
  const recommendations = useMemo(() => findExerciseReplacements(source, filteredCandidates), [filteredCandidates, source]);
  const searchResults = useMemo(() => query.trim()
    ? searchExerciseCatalog(filteredCandidates.filter(exercise => exercise.id !== source.id), query)
    : [], [filteredCandidates, query, source.id]);
  const manualResults = useMemo(() => searchResults.map(result => result.exercise), [searchResults]);
  const recommendedSearchResults = useMemo(() => query.trim()
    ? searchExerciseReplacements(source, filteredCandidates, query).slice(0, 6)
    : [], [filteredCandidates, query, source]);
  const generalSearchResults = useMemo(() => {
    const recommendedIds = new Set(recommendedSearchResults.map(item => item.exercise.id));
    return manualResults.filter(exercise => !recommendedIds.has(exercise.id));
  }, [manualResults, recommendedSearchResults]);

  return (
    <BottomSheet title={source.name} eyebrow="Заменить упражнение" onClose={onClose} tall headerContent={
      <CatalogPickerControls viewport={pickerViewport} hasFilters={catalogFilters.equipment!=='all'||catalogFilters.scope!=='all'||muscle!=='all'} search={<div className="relative cf-motion-search">
        <Search className="cf-motion-search-icon absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Найти другое упражнение" aria-label="Поиск замены" className="input-field pl-9 w-full" />
      </div>}><CatalogPickerFilters {...catalogFilters} />
      <select aria-label="Мышечная группа" className="input-field mt-2 text-xs py-1.5" value={muscle} onChange={event=>setMuscle(event.target.value)}><option value="all">Все мышцы</option>{muscles.map(group=><option key={group}>{group}</option>)}</select></CatalogPickerControls>
    }>
          <CatalogLoadNotice state={catalogState} onRetry={retryCatalog} hasResults={filteredCandidates.length>0}/>
          {query.trim() ? (
            <section className="py-2">
              {recommendedSearchResults.length > 0 && (
                <div className="mb-4">
                  <h3 className="text-xs font-semibold text-gray-500 mb-2">Рекомендуемые замены</h3>
                  {recommendedSearchResults.map(item => (
                    <ExerciseMediaRow key={item.exercise.id} exercise={item.exercise} onSelect={()=>onSelect(item.exercise)} action="replace" fallback="replacement" outerClassName="border-b border-gray-50 last:border-0">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-gray-900 line-clamp-2 break-words">{item.exercise.name}</span>
                        <span className="block text-xs text-gray-400 truncate">{item.reasons.join(' · ')}</span>
                      </span>
                    </ExerciseMediaRow>
                  ))}
                </div>
              )}
              {generalSearchResults.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-gray-500 mb-2">Все подходящие упражнения</h3>
                  {generalSearchResults.map(exercise => (
                    <ExerciseMediaRow key={exercise.id} exercise={exercise} onSelect={()=>onSelect(exercise)} action="replace" fallback="replacement" outerClassName="border-b border-gray-50 last:border-0">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-gray-900 line-clamp-2 break-words">{exercise.name}</span>
                        <span className="block text-xs text-gray-400 truncate">{exercise.muscle_group} · {equipmentLabels(exercise).join(", ")}</span>
                      </span>
                    </ExerciseMediaRow>
                  ))}
                </div>
              )}
              {catalogState==='ready' && manualResults.length === 0 && <p className="py-8 text-center text-sm text-gray-400">Ничего не найдено</p>}
            </section>
          ) : route.length > 0 ? (
            <section className="py-2">
              <p className="text-xs text-gray-500 px-2 mb-2">Уточните вариант. Чтобы оставить прежнюю запись, закройте окно.</p>
              <CatalogRows exercises={route} query="" renderItem={exercise=><ExerciseMediaRow exercise={exercise} onSelect={()=>onSelect(exercise)} action="replace" fallback="replacement"><span className="text-sm">{exercise.name}</span></ExerciseMediaRow>} />
            </section>
          ) : recommendations.length > 0 ? (
            TIER_ORDER.map(tier => {
              const items = recommendations.filter(item => item.tier === tier);
              if (items.length === 0) return null;
              return (
                <section key={tier} className="pt-4">
                  <h3 className="text-xs font-semibold text-gray-500 mb-1">{exerciseReplacementTierLabel[tier]}</h3>
                  {items.slice(0, tier === 'direct' ? 6 : 4).map(item => (
                    <ExerciseMediaRow key={item.exercise.id} exercise={item.exercise} onSelect={()=>onSelect(item.exercise)} action="replace" fallback="replacement" outerClassName="border-b border-gray-50 last:border-0">
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-gray-900 line-clamp-2 break-words">{item.exercise.name}</span>
                        <span className="block text-xs text-gray-400 truncate">{item.reasons.join(' · ') || `${item.exercise.muscle_group} · ${item.exercise.equipment}`}</span>
                      </span>
                      <span className="text-[10px] text-gray-300 tabular-nums">{Math.round(item.score)}</span>
                    </ExerciseMediaRow>
                  ))}
                </section>
              );
            })
          ) : catalogState==='ready' ? (
            <div className="p-8 text-center">
              <p className="text-sm text-gray-500">Похожих упражнений пока не найдено.</p>
              <p className="text-xs text-gray-400 mt-1">Используйте поиск выше, чтобы выбрать вручную.</p>
            </div>
          ) : null}
    </BottomSheet>
  );
}
