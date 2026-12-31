import { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, Plus } from 'lucide-react';
import BottomSheet from './BottomSheet';
import type { ExerciseMediaSubject } from '../lib/exerciseMedia';
import type { DisplayExerciseMedia } from '../lib/exerciseMediaPolicy';
import Dumbbell from './CoachModeDumbbellIcon';

function Phase({src,label}:{src:string;label:string}){
  const [failed,setFailed]=useState(false);
  return <figure className="min-w-0 m-0">
    <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-[#E8EAEC] flex items-center justify-center" data-media-frame>
      {failed?<span className="text-center text-xs text-gray-500 px-2"><Dumbbell className="h-5 w-5 mx-auto mb-1"/>Изображение недоступно</span>:<img src={src} alt={label} decoding="async" onError={()=>setFailed(true)} style={{width:"calc(100% - 1rem)",height:"calc(100% - 1rem)"}} className="absolute inset-2 object-contain"/>}
    </div><figcaption className="mt-2 text-center text-xs text-gray-600">{label}</figcaption>
  </figure>;
}

/** A marker preserves the underlying picker on browser Back without changing route or workout state. */
function useMediaBack(onClose:()=>void){
  const marker=useRef(`media-${Math.random().toString(36).slice(2)}`);
  const closed=useRef(false),closing=useRef(false);
  const previousState=useRef<unknown>(null),pendingAction=useRef<(()=>void)|undefined>(undefined);
  const timeout=useRef<number|undefined>(undefined),closeRef=useRef(onClose);closeRef.current=onClose;
  const finish=()=>{if(closed.current)return;closed.current=true;window.clearTimeout(timeout.current);closeRef.current();pendingAction.current?.();};
  useEffect(()=>{
    const id=marker.current; previousState.current=window.history.state;
    try{window.history.pushState({...window.history.state,coachmodeMediaPreview:id},'');}catch{/* File / embedded browsers may decline history. */}
    const pop=()=>{if(window.history.state?.coachmodeMediaPreview!==id)finish();};
    window.addEventListener('popstate',pop);
    return ()=>{window.clearTimeout(timeout.current);window.removeEventListener('popstate',pop);if(window.history.state?.coachmodeMediaPreview===id&&!closed.current)window.history.replaceState(previousState.current,'');};
  // Separate history entry belongs to this mounted preview.
  },[]);
  return (after?:()=>void)=>{if(closing.current||closed.current)return;closing.current=true;pendingAction.current=after;
    if(window.history.state?.coachmodeMediaPreview===marker.current){
      window.history.back();
      timeout.current=window.setTimeout(()=>{if(window.history.state?.coachmodeMediaPreview===marker.current)window.history.replaceState(previousState.current,'');finish();},350);
    }else finish();
  };
}

export default function ExerciseMediaPreview({exercise,media,onClose,onSelect,action='add'}:{exercise:ExerciseMediaSubject;media:DisplayExerciseMedia;onClose:()=>void;onSelect?:()=>void;action?:'add'|'replace'|'choose'}){
  const close=useMediaBack(onClose);
  const actionText=action==='replace'?'Заменить упражнение':action==='choose'?'Выбрать упражнение':'Добавить упражнение';
  const select=()=>close(onSelect);
  return <BottomSheet title={exercise.name} wrapTitle eyebrow="Упражнение" onClose={()=>close()}>
    <div className="pb-2" data-exercise-media-preview={exercise.id}>
      <p className="text-xs text-gray-600 mb-3">{exercise.muscle_group}</p>
      {media.status==='review'&&<p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 mb-3"><span>Предварительная иллюстрация · не проверена тренером</span><span className="block mt-1">Только для визуального ознакомления.</span></p>}
      <div className={media.displayMode==='static'?'grid grid-cols-1 gap-2':'grid grid-cols-2 gap-2 sm:gap-4'}>
        <Phase key={media.startImage} src={media.startImage} label={media.displayMode==='static'?'Положение тела':'Начальное положение'}/>
        {media.displayMode!=='static'&&<Phase key={media.endImage} src={media.endImage} label="Конечное положение"/>}
      </div>
      {media.attribution&&<p className="text-[11px] leading-4 text-gray-500 mt-3 break-words">{media.attribution}{media.sourceUrl&&<> · <a href={media.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">Источник</a></>}{media.licenseUrl&&<> · <a href={media.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">{media.license}</a></>}</p>}
      {onSelect&&<button type="button" className="btn-primary w-full gap-2 mt-4" onClick={select}>{action==='replace'?<ArrowRightLeft className="h-4 w-4"/>:<Plus className="h-4 w-4"/>}{actionText}</button>}
      <button type="button" className="btn-ghost w-full mt-2 min-h-11" onClick={()=>close()}>Готово</button>
    </div>
  </BottomSheet>;
}
