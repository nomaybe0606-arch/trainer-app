import { useEffect, useMemo, useRef, useState } from 'react';
import { CompletionMark, MotionNumber } from './MotionFeedback';
import { loadLatestExercisePerformances, type ClientExerciseHistoryItem } from '../lib/exerciseHistoryService';
import { resultChanges, resultRows, resultTotals, setResult } from '../lib/workoutResults';
import { workoutHistoryDate } from '../lib/workoutHistoryOrder';
import type { WorkoutDetail } from '../lib/workoutDetail';

interface Props {
  workout: WorkoutDetail;
  clientName: string;
  names: Map<string,string>;
  onEdit: () => void;
  onHistory: (id: string) => void;
  onDone: () => void;
  nextClient?: string;
  animateCompletion?:boolean;
  onCompletionMotionShown?:()=>void;
}

function Note({title,body}: {title:string;body:string}) {
  const value = body.trim();
  const long = value.length > 110 || value.split('\n').length > 2;
  const [open,setOpen] = useState(false);
  return <div className="text-sm">
    <h3 className="font-semibold">{title}</h3>
    <p className="whitespace-pre-wrap">{long && !open ? value.slice(0,110).split('\n').slice(0,2).join('\n') + '…' : value}</p>
    {long && <button className="btn-ghost text-xs" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Свернуть':'Читать полностью'}</button>}
  </div>;
}

export default function WorkoutSummary({workout,clientName,names,onEdit,onHistory,onDone,nextClient,animateCompletion=false,onCompletionMotionShown}: Props) {
  const animate=useRef(animateCompletion).current;
  const shown=useRef(onCompletionMotionShown);
  useEffect(()=>{if(animate)shown.current?.();},[animate]);
  const rows = useMemo(()=>resultRows(workout),[workout]);
  const totals = resultTotals(rows);
  const day = workoutHistoryDate(workout);
  const [history,setHistory] = useState<Record<string,ClientExerciseHistoryItem | undefined> | null>(null);
  const [failed,setFailed] = useState(false);
  const [attempt,retry] = useState(0);
  const hasTargets = rows.some(row=>row.facts.length && row.ex.exercise_id);
  useEffect(()=>{
    let cancelled = false;
    const targets = rows
      .filter(row => row.facts.length && row.ex.exercise_id)
      .map(({ex,name}) => ({id:ex.exercise_id,name}));
    if (!targets.length || !day) return;
    void loadLatestExercisePerformances({clientId:workout.client_id,targets,excludeWorkoutId:workout.id,completedReview:true})
      .then(items=>{if (!cancelled) setHistory(items);})
      .catch(()=>{if (!cancelled) setFailed(true);});
    return ()=>{cancelled=true;};
  },[workout,rows,attempt,day]);

  const comparisons = resultChanges(rows,history ?? {});
  const comments = rows.filter(row=>row.ex.notes?.trim());
  const substitutions = rows.filter(({ex})=>ex.is_substitution && ex.original_exercise_id && ex.original_exercise_id !== ex.exercise_id);
  const date = day && new Date(day+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
  return <div data-workout-summary className="mx-auto max-w-2xl p-4 pb-[var(--cf-nav-clearance)] space-y-3 text-gray-900 text-sm [overflow-wrap:anywhere]">
    <section className="card p-4 space-y-2">
      <p className="flex items-center gap-2 font-semibold text-[var(--success)]"><CompletionMark animate={animate}/>Тренировка завершена</p>
      <h2 className="text-lg font-bold">{workout.name || 'Тренировка'}</h2>
      <p>{[clientName,date].filter(Boolean).join(' · ')}</p>
      <div className={`border-t border-gray-100 pt-2 grid grid-cols-3 text-xs gap-2 ${animate?'cf-motion-stagger':''}`}>
        {[[totals.exercises,'Упражнений'],[totals.done,'Подходов выполнено'],[totals.skipped,'Пропущено']].map(([value,label])=>
          <div key={label}><strong className="block text-xl tabular-nums"><MotionNumber value={value} minChars={1} animateInitial={animate}/></strong>{label}</div>)}
      </div>
      {totals.unknown>0 && <p>Без полных данных · {totals.unknown}</p>}
      {totals.kg>0 && <p>Тоннаж · <MotionNumber value={totals.kg} minChars={5} animateInitial={animate}/> кг</p>}
      {!totals.done && <p>Нет подтверждённых результатов.</p>}
    </section>
    {hasTargets && <section className="card p-4 space-y-2">
      <h2 className="font-bold">С прошлого выполнения</h2>
      {!day ? <p>Для сравнения нужна дата занятия.</p> : failed
        ? <p role="status">Не удалось загрузить историю. <button className="underline min-h-11" onClick={()=>{setFailed(false);retry(attempt+1);}}>Повторить</button></p>
        : !history ? <p role="status">Проверяем историю…</p>
        : !comparisons.length ? <p>Нет сопоставимых подходов.</p>
        : comparisons.map(group=>{
          const changed = group.details.filter(d=>d.changed);
          const example = changed[0];
          return <details key={group.id} className="border-t border-gray-100">
            <summary className="cursor-pointer py-2 min-h-11 font-semibold">{group.name}
              <span className="block text-xs font-normal text-[var(--neutral)]">{changed.length
                ? 'Подход ' + example.number + ' · ' + example.change + (changed.length > 1 ? ' · ещё ' + (changed.length - 1) : '')
                : 'Без изменений'}</span>
            </summary>
            {group.date && <p className="text-xs">Сравнение с {group.date.split('-').reverse().join('.')}</p>}
            {group.details.map(item=><div key={item.number} className="py-2 text-xs">
              <p>Подход {item.number} · {item.before} → {item.after}</p>
              <p className="font-semibold">{item.change}</p>
            </div>)}
          </details>;
        })}
    </section>}
    {!!substitutions.length && <section className="card p-4 space-y-2">
      <h2 className="font-bold">Замены</h2>
      {substitutions.map(({ex,name})=><p key={ex.id}>{names.get(ex.original_exercise_id!) || 'Исходное упражнение'} → {name}</p>)}
    </section>}
    {(workout.notes?.trim() || comments.length>0) && <section className="card p-4 space-y-3">
      <h2 className="font-bold">Комментарии</h2>
      {workout.notes?.trim() && <Note title="К тренировке" body={workout.notes}/>}
      {comments.map(({ex,name})=><Note key={ex.id} title={name} body={ex.notes!}/>)}
    </section>}
    <details className="card px-4" data-results>
      <summary className="cursor-pointer font-bold py-4">Все результаты</summary>
      {rows.map(({ex,name,sets,facts})=><section key={ex.id} className="border-t border-gray-100 py-3 space-y-1">
        <h3 className="font-semibold">{name}</h3>
        <p className="text-xs text-[var(--neutral)]">{facts.length ? facts.length===sets.length ? 'Выполнено' : 'Частично' : 'Нет выполненных подходов'} · {facts.length} из {sets.length}</p>
        {sets.map(row=><p key={row.id} data-result={row.completed && facts.includes(row)?'done':'skipped'}>{row.set_number}. {setResult(ex,row)}</p>)}
        <button type="button" className="btn-ghost text-xs min-h-11" onClick={()=>onHistory(ex.id)}>История упражнения</button>
      </section>)}
    </details>
    {nextClient && <p className="text-center text-xs">Далее в группе · {nextClient}</p>}
    <button type="button" className="btn-primary w-full" onClick={onDone}>Готово</button>
    <button type="button" className="btn-ghost w-full text-sm" onClick={onEdit}>Исправить результаты</button>
  </div>;
}
