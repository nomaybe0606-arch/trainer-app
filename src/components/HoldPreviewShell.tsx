import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { holdPreviewPosition } from '../lib/holdPreviewPosition';
import { X } from 'lucide-react';

interface Props {
  title: string;
  subtitle?: string | null;
  children: ReactNode;
  anchor?: HTMLElement;
  id?: string;
  overflowHint?: string;
  onClose?: () => void;
}

export default function HoldPreviewShell({ title, subtitle, children, anchor, id, overflowHint, onClose }: Props) {
  if (anchor) return <AnchoredPreview title={title} subtitle={subtitle} anchor={anchor} id={id} overflowHint={overflowHint}>{children}</AnchoredPreview>;
  return (
    <div className={`${onClose ? 'pointer-events-auto' : 'pointer-events-none'} fixed inset-0 z-[90] flex items-center justify-center bg-black/35 p-5 backdrop-blur-[1px]`} onClick={onClose}>
      <div role={onClose ? 'dialog' : undefined} aria-modal={onClose ? true : undefined} aria-label={onClose ? title : undefined} className="max-h-[72vh] w-full max-w-sm overflow-hidden rounded-2xl border border-white/30 bg-white shadow-2xl" onClick={event => event.stopPropagation()}>
        <div className="border-b border-gray-100 px-4 py-3.5">
          <div className="flex items-center gap-2"><p className="min-w-0 flex-1 truncate text-base font-bold text-gray-900">{title}</p>{onClose && <button type="button" className="btn-ghost min-h-10 min-w-10" onClick={onClose} aria-label="Закрыть просмотр"><X className="h-4 w-4" /></button>}</div>
          {subtitle && <p className="mt-0.5 line-clamp-2 text-xs text-gray-400">{subtitle}</p>}
        </div>
        <div className="max-h-[calc(72vh-5rem)] overflow-y-auto p-2">{children}</div>
      </div>
    </div>
  );
}

function AnchoredPreview({title,subtitle,children,anchor,id,overflowHint}:Props&{anchor:HTMLElement}) {
  const boundary=useRef<HTMLDivElement>(null),card=useRef<HTMLDivElement>(null);
  const [position,setPosition]=useState({left:0,top:0,width:320,maxHeight:300,ready:false,overflow:false});
  useLayoutEffect(()=>{
    const update=()=>{
      if(!boundary.current||!card.current||!anchor.isConnected)return;
      const rect=boundary.current.getBoundingClientRect(),viewport=window.visualViewport;
      const top=Math.max(rect.top,(viewport?.offsetTop??0)+8),left=Math.max(rect.left,(viewport?.offsetLeft??0)+8);
      const bottom=Math.min(rect.bottom,(viewport?.offsetTop??0)+(viewport?.height??window.innerHeight)-8);
      const right=Math.min(rect.right,(viewport?.offsetLeft??0)+(viewport?.width??window.innerWidth)-8);
      const nav=document.querySelector('.cf-nav')?.getBoundingClientRect();
      const bounds={top,left,right,bottom:nav&&nav.top>top?Math.min(bottom,nav.top-8):bottom};
      const placed=holdPreviewPosition(anchor.getBoundingClientRect(),bounds,320,card.current.getBoundingClientRect().height);
      const content=card.current.querySelector<HTMLElement>('[data-preview-content]'),header=card.current.querySelector<HTMLElement>('.cf-calendar-preview-header');
      const overflow=(content?.scrollHeight??0)+(header?.offsetHeight??0)+2>placed.maxHeight;
      setPosition({...placed,left:placed.left-rect.left,top:placed.top-rect.top,ready:true,overflow});
    };
    update();
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);
    if(card.current)observer?.observe(card.current);
    window.addEventListener('resize',update);window.visualViewport?.addEventListener('resize',update);
    return()=>{observer?.disconnect();window.removeEventListener('resize',update);window.visualViewport?.removeEventListener('resize',update);};
  },[anchor,children]);
  return createPortal(<div ref={boundary} className="cf-calendar-preview-boundary">
    <div ref={card} id={id} role="tooltip" className="cf-calendar-preview" style={{left:position.left,top:position.top,width:position.width,maxHeight:position.maxHeight,visibility:position.ready?'visible':'hidden'}}>
      <div className="cf-calendar-preview-header"><p>{title}</p>{subtitle&&<p>{subtitle}</p>}</div>
      <div className="cf-calendar-preview-content" data-preview-content>{children}</div>
      {position.overflow&&overflowHint&&<p className="cf-calendar-preview-footer">{overflowHint}</p>}
    </div>
  </div>,document.body);
}
