import { Fragment, type ReactNode } from 'react';
import { equipmentOptions, type CatalogScope } from '../lib/catalogFilters';
import { normalizeExerciseSearchText } from '../lib/exerciseSearch';
import type { Exercise } from '../lib/types';
export function CatalogPickerFilters({ equipment, setEquipment, scope, setScope, showFavorites=true }: {
  equipment:string; setEquipment:(value:string)=>void; scope:CatalogScope; setScope:(value:CatalogScope)=>void; showFavorites?:boolean;
}) {
  return <div className="mt-2 grid grid-cols-2 gap-2">
    <select aria-label="Оборудование" className="input-field min-w-0 text-xs py-1.5" value={equipment} onChange={e=>setEquipment(e.target.value)}>
      <option value="all">Все снаряды</option>{equipmentOptions.map(value=><option key={value}>{value}</option>)}
    </select>
    <select aria-label="Источник упражнений" className="input-field min-w-0 text-xs py-1.5" value={scope} onChange={e=>setScope(e.target.value as CatalogScope)}>
      <option value="all">Все записи</option>{showFavorites&&<option value="favorite">Избранное</option>}
      <option value="recent">Недавние</option><option value="custom">Мои упражнения</option>
    </select>
  </div>;
}
export function CatalogRows({ exercises, query, renderItem }: { exercises:Exercise[]; query:string; renderItem:(exercise:Exercise)=>ReactNode }) {
  const q=normalizeExerciseSearchText(query);
  const groups = new Map<string,Exercise[]>();
  const seen = new Set<string>();
  for (const exercise of exercises) {
    const group=exercise.is_custom?undefined:exercise.catalog_meta?.groupKey;
    if (group) groups.set(group,[...(groups.get(group)??[]),exercise]);
  }
  return <>{exercises.map(exercise=>{
    const group=exercise.is_custom?undefined:exercise.catalog_meta?.groupKey;
    const items=group?groups.get(group):undefined;
    // A precise query for one variation is an immediate result, not a nested menu.
    const exact=items?.filter(item=>q&&[item.name,...(item.catalog_meta?.aliases??[])].some(label=>normalizeExerciseSearchText(label)===q));
    if(!group||!items||items.length<2||exact?.length===1) return <Fragment key={exercise.id}>{renderItem(exercise)}</Fragment>;
    if(seen.has(group)) return null;
    seen.add(group);
    return <details key={group} className="border-b border-gray-100">
      <summary className="pressable px-4 py-3 text-sm text-gray-900 font-medium cursor-pointer">{exercise.catalog_meta?.groupTitle??exercise.name} <span className="text-xs text-gray-500">· {items.length} варианта</span></summary>
      <div className="border-l-2 border-primary-100 pl-2">{items.map(item=><Fragment key={item.id}>{renderItem(item)}</Fragment>)}</div>
    </details>;
  })}</>;
}
