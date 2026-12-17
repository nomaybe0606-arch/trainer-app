import type { ExerciseVariationType, ExerciseVariationValue } from '../lib/types';
import { displayWeight, measurementTypeOf, weightInKg, weightUnitLabel, type ExerciseMeasurement } from '../lib/exerciseMeasurements';
import type { PlanSet } from '../lib/workoutCopy';
import ZeroClearingNumberInput from './ZeroClearingNumberInput';
import ExerciseVariationPicker from './ExerciseVariationPicker';
import { X, Plus } from 'lucide-react';

export default function PlannedSetsEditor({ sets, measurement, variationType, sources, disabled, onChange }: {
  sets: PlanSet[]; measurement: ExerciseMeasurement; variationType: ExerciseVariationType;
  sources?: string[]; disabled?: boolean; onChange: (sets: PlanSet[]) => void;
}) {
  const time=measurementTypeOf(measurement.measurementType)==='time';
  const change=(index:number,patch:Partial<PlanSet>)=>onChange(sets.map((set,i)=>i===index?{...set,...patch}:set));
  return <div data-planned-sets className="space-y-2">
    <div className="grid grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-center gap-2 text-xs text-gray-600"><span>№</span><span>Вес, {weightUnitLabel(measurement.weightUnit)}</span><span>{time?'Секунды':'Повторения'}</span><span /></div>
    {sets.map((set,index)=><div key={index} className="rounded-lg border border-gray-100 px-2 py-2">
      <div className="grid grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)_2.75rem] items-center gap-2">
        <span className="text-sm text-gray-600">{index+1}</span>
        <ZeroClearingNumberInput disabled={disabled} value={displayWeight(set.weight,measurement.weightUnit)} onValueChange={v=>change(index,{weight:weightInKg(v===''?null:Number(v),measurement.weightUnit)})} className="input-field min-w-0 text-center" aria-label={'Вес подхода '+(index+1)} data-set-input />
        <ZeroClearingNumberInput disabled={disabled} value={time?set.duration_seconds??null:set.reps||null} onValueChange={v=>change(index,time?{duration_seconds:v===''?null:Number(v)}:{reps:v===''?0:Number(v)})} className="input-field min-w-0 text-center" aria-label={'Показатель подхода '+(index+1)} data-set-input />
        <button type="button" className="btn-ghost min-h-11 min-w-11" disabled={disabled} aria-label={'Удалить подход '+(index+1)} onClick={()=>onChange(sets.filter((_,i)=>i!==index))}><X className="h-4 w-4" /></button>
      </div>
      {sources?.[index]==='plan'&&<p className="mt-1 text-xs text-gray-600">На основе сохранённого плана</p>}
      <details className="mt-1 text-xs text-gray-600"><summary className="flex min-h-11 cursor-pointer items-center">{set.variation_value?(set.variation_value==='narrow'?'Узкий':set.variation_value==='wide'?'Широкий':'Средний')+' хват · ':''}{set.rpe!=null?'RPE '+set.rpe:'Параметры подхода'}</summary>
        <div className="flex items-end gap-3">
          <label className="min-w-0 flex-1">Целевой RPE<ZeroClearingNumberInput disabled={disabled} value={set.rpe??null} min={0} max={10} step={0.5} onValueChange={v=>change(index,{rpe:v===''?null:Number(v)})} className="input-field mt-1 text-center" aria-label={'RPE подхода '+(index+1)} /></label>
          {(variationType==='grip_width'||variationType==='stance_width')&&<ExerciseVariationPicker disabled={disabled} type={variationType} value={(set.variation_value??null) as ExerciseVariationValue|null} onChange={v=>change(index,{variation_value:v})} />}
        </div>
      </details>
    </div>)}
    <button type="button" className="btn-secondary min-h-11 w-full gap-2 text-sm" disabled={disabled} onClick={()=>onChange([...sets,{weight:null,reps:0,duration_seconds:null,rpe:null,variation_value:null}])}><Plus className="h-4 w-4" />Добавить подход</button>
  </div>;
}
