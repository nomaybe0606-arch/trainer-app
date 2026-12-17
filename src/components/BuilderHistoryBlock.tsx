import { useState } from 'react';
import type { ClientExerciseHistoryItem } from '../lib/exerciseHistoryModel';
import type { ExerciseVariationType } from '../lib/types';
import { formatPerformance } from '../lib/exerciseMeasurements';
import { readableWorkoutDate } from '../lib/workoutPlanning';
import PerformanceTrend from './PerformanceTrend';

function Results({item,type}:{item:ClientExerciseHistoryItem;type:ExerciseVariationType}) {
  return <>
    <ol data-variation-history className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-800">{item.performedSets.map((set,index)=><li key={index}>{set.setNumber}. {formatPerformance(set.weight,set.reps,set.durationSeconds,item.weightUnit,item.measurementType)}{set.variation?<span className="ml-1 text-xs text-gray-600">{type==='stance_width'?(set.variation==='narrow'?'узкая постановка':set.variation==='wide'?'широкая постановка':'средняя постановка'):(set.variation==='narrow'?'узкий':set.variation==='wide'?'широкий':'средний')+(type==='grip_width'?' хват':'')}</span>:null}</li>)}</ol>
    {item.notes&&(item.notes.length<=140?<p data-no-translate className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-700">{item.notes}</p>:<details className="group mt-2 text-sm text-gray-700"><summary className="min-h-11 cursor-pointer py-2"><span className="text-xs font-medium">Комментарий тренера</span><span data-no-translate className="mt-1 line-clamp-2 break-words group-open:hidden">{item.notes}</span></summary><p data-no-translate className="whitespace-pre-wrap break-words pb-2">{item.notes}</p></details>)}

  </>;
}
export default function BuilderHistoryBlock({previous,items,type,loading,error,hasMore,onMore,onRetry,onApply}: {
  previous?:ClientExerciseHistoryItem;items:ClientExerciseHistoryItem[];type:ExerciseVariationType;
  loading:boolean;error:boolean;hasMore:boolean;onMore:()=>void;onRetry:()=>void;onApply?:()=>void;
}) {
  const [open,setOpen]=useState(false);
  if(!previous&&!items.length&&!error)return null;
  const earlier=items.filter(item=>item.workoutId!==previous?.workoutId);
  return <section aria-label="Предыдущее выполнение" className="rounded-xl bg-gray-50 px-3 py-2">
    <div className="flex items-center justify-between gap-2">
      <p className="min-w-0 text-sm font-medium text-gray-700">{previous?`Прошлый раз · ${readableWorkoutDate(previous.date)}`:'История упражнения'}</p>
      <button type="button" className="btn-ghost min-h-11 shrink-0 text-sm text-primary-600" aria-expanded={open} onClick={()=>setOpen(!open)}>История {open?'⌃':'›'}</button>
    </div>
    {previous&&<Results item={previous} type={type} />}
    {onApply&&previous&&<button type="button" className="btn-ghost min-h-11 w-full justify-start text-sm text-primary-600" onClick={onApply}>Использовать прошлые показатели</button>}
    {open&&<div className="mt-2 space-y-3 border-t border-gray-200 pt-2" aria-label="Расширенная история">
      <PerformanceTrend label="Вес последнего подхода · загруженная история" unit="кг" points={[...items].reverse().filter(item=>item.measurementType!=='time').map(item=>({date:item.date??'Без даты',value:item.lastWeight,detail:formatPerformance(item.lastWeight,item.lastReps,item.lastDurationSeconds,item.weightUnit,item.measurementType)}))} />
      {earlier.map((item,index)=><div key={`${item.workoutId}-${index}`} className="rounded-lg bg-white p-3"><p className="text-sm font-medium text-gray-800">{readableWorkoutDate(item.date)}</p><p data-no-translate className="break-words text-xs text-gray-600">{item.workoutName}</p><Results item={item} type={type} /></div>)}
      {!earlier.length&&!loading&&!error&&!hasMore&&<p className="text-sm text-gray-600">Более ранних выполнений нет.</p>}
      {error&&<button type="button" className="btn-secondary min-h-11 w-full text-sm" onClick={onRetry}>Повторить загрузку истории</button>}
      {hasMore&&<button type="button" disabled={loading} className="btn-secondary min-h-11 w-full text-sm" onClick={onMore}>{loading?'Загружаем…':'Показать ещё'}</button>}
    </div>}
  </section>;
}
