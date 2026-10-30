import {useState} from 'react';
import BottomSheet from './BottomSheet';
import type {WorkoutEditSession,WorkoutWriteReceipt} from '../lib/workoutEditSession';
import {readWorkoutEditSnapshot,resolveWorkoutPending} from '../lib/workoutService';
import type {WorkoutDetail} from '../lib/workoutDetail';
import type {WorkoutSaveSnapshot} from '../lib/workoutSaveConfirmation';
import {sameWorkoutStructure,workoutConflictDifferences} from '../lib/workoutConflicts';
export default function WorkoutConflictNotice({session,local,onServer,onReviewed,onReceipt,durable=true}: {
 durable?:boolean;session:WorkoutEditSession;local:WorkoutSaveSnapshot;onServer:(detail:WorkoutDetail)=>Promise<void>;
 onReviewed?:(detail:WorkoutDetail)=>Promise<void>;onReceipt:(receipt:WorkoutWriteReceipt,base:WorkoutDetail|null)=>Promise<void>;
}){
 const[review,setReview]=useState<WorkoutDetail|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 if(durable&&!session.conflict&&!session.pending?.outcome)return null;
 const retry=async()=>{setBusy(true);setError('');const base=session.baseline;try{const result=await resolveWorkoutPending(session);if(result)await onReceipt(result,base);}catch{setError('Подтвердить запрос не удалось. Черновик сохранён; повторной записи с новым идентификатором не было.');}finally{setBusy(false);}};
 const inspect=async()=>{setBusy(true);setError('');try{if(!session.workoutId)throw Error('Pending creation');setReview(await readWorkoutEditSnapshot(session.workoutId));}catch{setError('Серверная версия сейчас недоступна. Черновик остаётся на устройстве.');}finally{setBusy(false);}};
 const download=()=>{const blob=new Blob([JSON.stringify(local,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='CoachFlow-workout-draft.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const apply=async(action:(detail:WorkoutDetail)=>Promise<void>)=>{if(!review)return;setBusy(true);setError('');try{await action(review);setReview(null);}catch{setError('Версия снова изменилась или недоступна. Локальные правки сохранены; выполните сверку ещё раз.');}finally{setBusy(false);}};
 return <><aside role="alert" className="mx-4 mt-3 rounded-xl bg-amber-50 border border-amber-100 p-3 text-xs text-amber-900">
  <p>{!durable?'Не удалось сохранить черновик на устройстве. Не закрывайте экран — скачайте копию перед уходом.':session.conflict?'Тренировка изменена в другой сессии. Ваши правки сохранены в черновике.':'Исход сохранения не подтверждён. Не создавайте повторную тренировку — сначала проверьте этот запрос.'}</p>
  <div className="flex flex-wrap gap-2 mt-2">
   {!session.conflict&&<button type="button" className="btn-ghost text-xs" disabled={busy} onClick={()=>void retry()}>Проверить исход запроса</button>}
   {session.workoutId&&<button type="button" className="btn-ghost text-xs" disabled={busy} onClick={()=>void inspect()}>Сверить с сервером</button>}
   <button type="button" className="btn-ghost text-xs" onClick={download}>Скачать черновик</button>
  </div>{error&&<p className="mt-2">{error}</p>}
 </aside>{review&&<BottomSheet title="Сверка сохранённых данных" onClose={()=>setReview(null)}>
  <p className="text-xs mb-3">Локальный черновик не будет удалён. Перед сменой версии он сохраняется отдельно на этом устройстве.</p>
  <p className="text-sm mb-3">На сервере: {review.name} · {review.workout_exercises.length} упр.</p>
  <div className="space-y-2">{workoutConflictDifferences(local,review).map((diff,i)=><div key={i} className="text-xs rounded-lg bg-gray-50 p-2"><strong>{diff.label}</strong><div>Черновик: {diff.local}</div><div>Сервер: {diff.server}</div></div>)}</div>
  <div className="flex flex-col gap-2 mt-4">
   {onReviewed&&sameWorkoutStructure(local,review)&&<button type="button" className="btn-primary text-xs" disabled={busy} onClick={()=>void apply(onReviewed)}>Сохранить проверенные правки</button>}
   <button type="button" className="btn-secondary text-xs" disabled={busy} onClick={()=>void apply(onServer)}>Загрузить серверную версию, сохранив черновик отдельно</button>
   <button type="button" className="btn-ghost text-xs" disabled={busy} onClick={()=>setReview(null)}>Оставить черновик без изменений</button>
  </div>
 </BottomSheet>}</>;
}
