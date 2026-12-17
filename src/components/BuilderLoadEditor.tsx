import { useState } from 'react';
import { differentPlannedSets, plannedSets, type PlanningMode, type PlanningValues } from '../lib/workoutPlanning';
import { displayWeight, measurementTypeOf, weightInKg, weightUnitLabel } from '../lib/exerciseMeasurements';
import type { ExerciseVariationType } from '../lib/types';
import type { PlanSet } from '../lib/workoutCopy';
import PlannedSetsEditor from './PlannedSetsEditor';
import ZeroClearingNumberInput from './ZeroClearingNumberInput';

export default function BuilderLoadEditor({entry,onMode,onField,onSets}: {
  entry:PlanningValues & {planningMode?:PlanningMode;copySources?:string[];hasPerformedSets?:boolean;exercise:{variation_type:ExerciseVariationType}};
  onMode:(mode:PlanningMode)=>void;onField:(field:string,value:number|null)=>void;onSets:(sets:PlanSet[])=>void;
}) {
  const sets=plannedSets(entry),different=differentPlannedSets(sets),time=measurementTypeOf(entry.measurementType)==='time';
  const mode=entry.planningMode??(different?'individual':'shared');
  const [buffer,setBuffer]=useState({weight:entry.weight,reps:entry.reps,durationSeconds:entry.durationSeconds??null,sets:entry.sets});
  const modeChange=(next:PlanningMode)=>{setBuffer({weight:entry.weight,reps:entry.reps,durationSeconds:entry.durationSeconds??null,sets:entry.sets});onMode(next);};
  const field=(key:keyof typeof buffer,value:number|null)=>{
    setBuffer(current=>({...current,[key]:value}));
    if(!different){
      if(key==='sets'&&entry.initialSets&&sets.length)onSets(Array.from({length:Math.max(0,Math.trunc(value??0))},(_,index)=>({... (sets[index]??sets[0])})));
      else onField(key,value);
    }
  };
  return <section aria-label="Новая нагрузка" className="space-y-3">
    <div role="group" aria-label="Режим планирования" className="flex rounded-xl bg-gray-100 p-1">
      {([['shared','Одинаковые'],['individual','По подходам']] as const).map(([key,label])=><button key={key} type="button" aria-pressed={mode===key} className={`min-h-11 min-w-0 flex-1 rounded-lg px-2 text-sm font-medium ${mode===key?'bg-white text-gray-900 shadow-sm':'text-gray-600'}`} onClick={()=>modeChange(key)}>{label}</button>)}
    </div>
    {mode==='shared'?<>
      {different&&<p className="text-sm text-gray-600">Индивидуальные значения сохранены. Общие значения заменят их только после применения.</p>}
      <div data-shared-load className="grid grid-cols-3 gap-2">
        {([{key:'weight',label:`Вес, ${weightUnitLabel(entry.weightUnit)}`},{key:'sets',label:'Подходы'},{key:time?'durationSeconds':'reps',label:time?'Секунды':'Повторы'}] as const).map(({key,label})=>{
          const current=different?buffer:entry;
          const value=key==='weight'?displayWeight(current.weight,entry.weightUnit):current[key]||null;
          return <label key={key} className="block min-w-0 text-xs text-gray-600">{label}<ZeroClearingNumberInput disabled={entry.hasPerformedSets} value={value??null} aria-label={label} data-set-input className="input-field mt-1 text-center" min={0} step={key==='reps'||key==='sets'?1:'any'} onValueChange={v=>field(key,key==='weight'?weightInKg(v===''?null:Number(v),entry.weightUnit):v===''?key==='durationSeconds'?null:0:Number(v))} /></label>;
        })}
      </div>
      {different&&<button type="button" className="btn-secondary min-h-11 w-full text-sm" disabled={entry.hasPerformedSets} onClick={()=>{
        if(!window.confirm('Заменить индивидуальные показатели всех подходов общими значениями?'))return;
        onSets(Array.from({length:Math.max(0,Math.trunc(buffer.sets))},(_,index)=>({weight:buffer.weight,reps:time?0:buffer.reps,duration_seconds:time?buffer.durationSeconds:null,rpe:sets[index]?.rpe??entry.rpe,variation_value:sets[index]?.variation_value??null})));
      }}>Применить ко всем подходам</button>}
    </>:<PlannedSetsEditor sets={sets} measurement={entry} variationType={entry.exercise.variation_type} sources={entry.copySources} disabled={entry.hasPerformedSets} onChange={onSets} />}
  </section>;
}
