import type { ExerciseVariationType, ExerciseVariationValue } from '../lib/types';
import { displayWeight, measurementTypeOf, weightInKg, weightUnitLabel, type ExerciseMeasurement } from '../lib/exerciseMeasurements';
import type { PlanSet } from '../lib/workoutCopy';
import ZeroClearingNumberInput from './ZeroClearingNumberInput';
import ExerciseVariationPicker from './ExerciseVariationPicker';

export default function PlannedSetsEditor({ sets, measurement, variationType, sources, disabled, onChange }: {
  sets: PlanSet[]; measurement: ExerciseMeasurement; variationType: ExerciseVariationType;
  sources?: string[]; disabled?: boolean; onChange: (sets: PlanSet[]) => void;
}) {
  const time=measurementTypeOf(measurement.measurementType)==='time';
  const change=(index:number,patch:Partial<PlanSet>)=>onChange(sets.map((set,i)=>i===index?{...set,...patch}:set));
  return <details className="rounded-lg border border-gray-100 p-3 text-xs" open={sources?true:undefined}>
    <summary className="cursor-pointer font-medium text-gray-700">План по подходам</summary>
    <p className="mt-1 text-gray-500">Показатели для нового выполнения</p>
    {sets.map((set,index)=><div key={index} className="mt-3 border-t border-gray-100 pt-2">
      <p className="mb-1 text-gray-500">Подход {index+1}{sources?.[index]==='actual'?' · на основе выполнения':sources?.[index]==='plan'?' · на основе плана':sources?.[index]==='unknown'?' · нагрузка не задана':''}</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-gray-500">Вес, {weightUnitLabel(measurement.weightUnit)}<ZeroClearingNumberInput disabled={disabled} value={displayWeight(set.weight,measurement.weightUnit)} onValueChange={v=>change(index,{weight:weightInKg(v===''?null:Number(v),measurement.weightUnit)})} className="input-field mt-1 text-center" aria-label={'Вес подхода '+(index+1)} /></label>
        <label className="text-gray-500">{time?'Секунды':'Повторения'}<ZeroClearingNumberInput disabled={disabled} value={time?set.duration_seconds??null:set.reps||null} onValueChange={v=>change(index,time?{duration_seconds:v===''?null:Number(v)}:{reps:v===''?0:Number(v)})} className="input-field mt-1 text-center" aria-label={'Показатель подхода '+(index+1)} /></label>
        <label className="text-gray-500">Целевой RPE<ZeroClearingNumberInput disabled={disabled} value={set.rpe??null} min={0} max={10} step={0.5} onValueChange={v=>change(index,{rpe:v===''?null:Number(v)})} className="input-field mt-1 text-center" aria-label={'RPE подхода '+(index+1)} /></label>
        {(variationType==='grip_width'||variationType==='stance_width')&&<div className="self-end"><ExerciseVariationPicker disabled={disabled} type={variationType} value={(set.variation_value??null) as ExerciseVariationValue|null} onChange={v=>change(index,{variation_value:v})} /></div>}
      </div>
    </div>)}
  </details>;
}
