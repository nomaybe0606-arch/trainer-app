import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Footprints, MoveHorizontal } from 'lucide-react';
import type { ExerciseVariationValue } from '../lib/types';
interface Props { type: 'grip_width'|'stance_width'; value: ExerciseVariationValue|null; onChange: (value: ExerciseVariationValue|null)=>void }
export default function ExerciseVariationPicker({type,value,onChange}:Props) {
  const [open,setOpen]=useState(false),[position,setPosition]=useState({top:0,left:0,maxHeight:220});
  const anchor=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null),id=useId();
  const grip=type==='grip_width';
  useLayoutEffect(()=>{
    if(!open)return;
    const update=()=>{
      const r=anchor.current?.getBoundingClientRect();if(!r)return;
      const viewport=window.visualViewport,left=viewport?.offsetLeft??0,top=viewport?.offsetTop??0,width=viewport?.width??window.innerWidth,height=viewport?.height??window.innerHeight;
      const below=top+height-r.bottom-12,above=r.top-top-12;
      const room=below>=188||below>=above?below:above;
      setPosition({left:Math.max(left+8,Math.min(r.right-160,left+width-168)),top:below>=188||below>=above?r.bottom+6:Math.max(top+8,r.top-Math.min(188,room)-6),maxHeight:Math.max(44,Math.min(188,room))});
    };
    update();
    const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!anchor.current?.contains(e.target)&&!menu.current?.contains(e.target))setOpen(false);};
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();setOpen(false);anchor.current?.focus();}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    // A portal is independent from the card's clipping and translated swipe surface.
    window.addEventListener('resize',update);window.addEventListener('scroll',update,true);window.visualViewport?.addEventListener('resize',update);window.visualViewport?.addEventListener('scroll',update);
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({preventScroll:true});
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);window.visualViewport?.removeEventListener('resize',update);window.visualViewport?.removeEventListener('scroll',update);};
  },[open]);
  return <>
    <button ref={anchor} type="button" data-no-swipe data-variation-trigger aria-label={grip?'Выбрать ширину хвата':'Выбрать постановку ног'} aria-expanded={open} aria-controls={open?id:undefined} aria-haspopup="menu" title={grip?'Хват':'Постановка ног'}
      onClick={()=>setOpen(v=>!v)} className={`pressable-icon inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-lg border bg-white px-2 transition-colors ${value?'border-primary-300 text-primary-600':'border-gray-200 text-gray-400'}`}>
      {grip?<MoveHorizontal className="h-4 w-4" aria-hidden="true"/>:<Footprints className="h-4 w-4" aria-hidden="true"/>}
      {value&&<span className="text-[10px] font-medium">{value==='narrow'?'узк.':value==='medium'?'ср.':'шир.'}</span>}
    </button>
    {open&&createPortal(<div ref={menu} id={id} role="menu" aria-label={grip?'Ширина хвата':'Постановка ног'} data-variation-menu className="cf-variation-menu" style={position}>
      {([null,'narrow','medium','wide'] as const).map(v=><button key={v??'none'} type="button" role="menuitemradio" aria-checked={value===v} onClick={()=>{onChange(v);setOpen(false);anchor.current?.focus({preventScroll:true});}}
        className={`pressable flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-xs ${value===v?'bg-primary-50 font-medium text-primary-700':'text-gray-700 hover:bg-gray-50'}`}>
        {v===null?'Не выбрано':v==='narrow'?(grip?'Узкий':'Узкая'):v==='medium'?(grip?'Средний':'Средняя'):(grip?'Широкий':'Широкая')}{value===v&&<Check className="h-3.5 w-3.5"/>}
      </button>)}
    </div>,document.body)}
  </>;
}
