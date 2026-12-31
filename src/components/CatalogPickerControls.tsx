import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';

/** Reuse measured visualViewport geometry; no second keyboard subtraction. */
export function catalogPickerCompact(viewport: CSSProperties) {
  const height = typeof viewport.height === 'string' ? Number.parseFloat(viewport.height) : Number(viewport.height);
  return Number.isFinite(height) && height > 0 && height <= 500;
}

/** The search input and filter controls stay mounted when the viewport changes.
 * In a short viewport only the secondary controls move into a local popover. */
export default function CatalogPickerControls({viewport, search, children, hasFilters=false}:{viewport:CSSProperties;search:ReactNode;children:ReactNode;hasFilters?:boolean}) {
  const compact=catalogPickerCompact(viewport);
  const [expanded,setExpanded]=useState(false);
  const id=useId();
  useEffect(()=>{if(!compact)setExpanded(false);},[compact]);
  const height=typeof viewport.height==='string'?viewport.height:`${viewport.height??500}px`;
  return <div className="cf-catalog-controls" data-compact={compact} style={{'--cf-catalog-visible-height': height} as CSSProperties}
    onKeyDown={event=>{if(compact&&expanded&&event.key==='Escape'){event.stopPropagation();event.preventDefault();setExpanded(false);}}}>
    <div className="cf-catalog-search-line">
      <div className="cf-catalog-search-slot">{search}</div>
      {compact&&<button type="button" className="btn-secondary cf-catalog-filter-toggle" aria-label="Фильтры поиска" aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(value=>!value)}><SlidersHorizontal className="h-4 w-4" aria-hidden="true"/><span>Фильтры</span>{hasFilters&&<span className="cf-catalog-filter-dot" aria-label="Есть выбранные фильтры"/>}</button>}
    </div>
    <div id={id} className="cf-catalog-filter-panel" hidden={compact&&!expanded}>
      {compact&&<div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-gray-900">Фильтры поиска</span><button type="button" className="btn-ghost min-h-11 min-w-11" aria-label="Закрыть фильтры" onClick={()=>setExpanded(false)}><X className="h-5 w-5"/></button></div>}
      {children}
      {compact&&<button type="button" className="btn-secondary mt-2 min-h-11 w-full text-sm" onClick={()=>setExpanded(false)}>Показать результаты</button>}
    </div>
  </div>;
}
