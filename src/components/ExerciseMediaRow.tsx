import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ArrowRightLeft, Maximize2 } from 'lucide-react';
import Dumbbell from './CoachModeDumbbellIcon';
import { useExerciseMedia, type ExerciseMediaSubject } from '../lib/exerciseMedia';
import type { DisplayExerciseMedia } from '../lib/exerciseMediaPolicy';
import ExerciseMediaPreview from './ExerciseMediaPreview';

type Action='add'|'replace'|'choose';
const MediaImage = ({media,onError}:{media:DisplayExerciseMedia;onError:()=>void}) => <img src={media.thumbnail} alt="" width={96} height={96} loading="lazy" decoding="async" onError={onError} className="absolute inset-0 h-full w-full object-contain"/>;
function ThumbButton({exercise,media,onOpen,onError}:{exercise:ExerciseMediaSubject;media:DisplayExerciseMedia;onOpen:()=>void;onError:()=>void}){
  return <button type="button" data-no-hold data-no-swipe data-exercise-media-thumb={exercise.id} aria-label={`Посмотреть упражнение: ${exercise.name}`} title="Посмотреть упражнение" onClick={event=>{event.stopPropagation();onOpen();}} className="pressable relative h-11 w-11 rounded-lg shrink-0 flex items-center justify-center" >
    <span className="relative h-10 w-10 rounded-lg bg-[#E8EAEC] overflow-hidden sm:h-[42px] sm:w-[42px]"><MediaImage media={media} onError={onError}/></span>
    <Maximize2 className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded bg-white p-0.5 text-gray-500" aria-hidden="true"/>
  </button>;
}
export function ExerciseMediaRow({exercise,onSelect,children,action='add',actionProps,extra,outerClassName='border-b border-gray-50',fallback='dumbbell'}:{exercise:ExerciseMediaSubject;onSelect:()=>void;children:ReactNode;action?:Action;actionProps?:ButtonHTMLAttributes<HTMLButtonElement>;extra?:ReactNode;outerClassName?:string;fallback?:'dumbbell'|'replacement'}){
  const media=useExerciseMedia(exercise);const [failed,setFailed]=useState<string|null>(null);const [preview,setPreview]=useState(false);
  const available=media&&failed!==media.thumbnail;
  const {className,onClick,...rest}=actionProps??{};
  return <div data-exercise-catalog-row={exercise.id} className={`flex items-center min-h-[65px] ${outerClassName}`}>
    {available&&<div className="ml-2 mr-1 shrink-0"><ThumbButton exercise={exercise} media={media} onOpen={()=>setPreview(true)} onError={()=>setFailed(media.thumbnail)}/></div>}
    <button {...rest} type="button" className={`pressable flex min-w-0 flex-1 items-center gap-2.5 text-left py-2.5 pr-2 ${available?'pl-1':'pl-3.5'} ${className??''}`} onClick={onClick??onSelect}>
      {!available&&<span className="relative h-10 w-10 shrink-0 rounded-lg bg-gray-100 flex items-center justify-center" data-exercise-media-fallback={exercise.id} aria-hidden="true">{fallback==='replacement'?<ArrowRightLeft className="h-4 w-4 text-primary-500"/>:<Dumbbell className="h-4 w-4 text-gray-400"/>}</span>}
      {children}
    </button>{extra}
    {preview&&media&&<ExerciseMediaPreview exercise={exercise} media={media} action={action} onClose={()=>setPreview(false)} onSelect={onSelect}/>}
  </div>;
}
/** Headers remain unchanged for exercises without eligible media. No fallback takes space in the workout rows. */
export function ExerciseMediaHeader({exercise}:{exercise:ExerciseMediaSubject|null|undefined}){
  const media=useExerciseMedia(exercise);const [failed,setFailed]=useState<string|null>(null);const [preview,setPreview]=useState(false);
  if(!exercise||!media||failed===media.thumbnail)return null;
  return <><ThumbButton exercise={exercise} media={media} onOpen={()=>setPreview(true)} onError={()=>setFailed(media.thumbnail)}/>{preview&&<ExerciseMediaPreview exercise={exercise} media={media} onClose={()=>setPreview(false)}/>}</>;
}
