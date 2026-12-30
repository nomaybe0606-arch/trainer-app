import type { Exercise } from './types';
import { useMemo, useState } from 'react';
export const equipmentOptions = ['Штанга','Гантели','Гиря','Тренажёр','Блочный тренажёр','Машина Смита','Собственный вес','Резинка','Турник','Брусья','Прочее оборудование'] as const;
export type CatalogScope = 'all' | 'favorite' | 'recent' | 'custom';
export const equipmentLabels = (exercise: Exercise): string[] => {
  if (!exercise.is_custom && exercise.catalog_meta?.equipmentKeys?.length) return exercise.catalog_meta.equipmentKeys;
  const e=exercise.equipment, n=exercise.name.toLowerCase();
  if (n.includes('смит')) return ['Машина Смита'];
  if (n.includes('подтягиван') && e==='Без оборудования') return ['Турник','Собственный вес'];
  if (n.includes('брусь') && e==='Без оборудования') return ['Брусья','Собственный вес'];
  if (e==='Блок') return ['Блочный тренажёр'];
  if (e==='Гравитрон') return ['Тренажёр'];
  if (e==='Без оборудования') return ['Собственный вес'];
  return equipmentOptions.some(option=>option===e) ? [e] : ['Прочее оборудование'];
};
export const matchCatalogFilters = (exercise: Exercise, equipment: string, scope: CatalogScope, favoriteIds: ReadonlySet<string>, recentIds: ReadonlySet<string>) =>
  (equipment==='all' || equipmentLabels(exercise).includes(equipment)) &&
  (scope==='all' || (scope==='favorite' && favoriteIds.has(exercise.id)) ||
    (scope==='recent' && recentIds.has(exercise.id)) || (scope==='custom' && exercise.is_custom));
const key = (trainerId: string) => 'coachmode:catalog-recent:'+trainerId;
function loadRecent(trainerId: string): string[] {
  if (!trainerId) return [];
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key(trainerId)) || '[]');
    return Array.isArray(value) ? value.filter((id): id is string=>typeof id==='string').slice(0,40) : [];
  } catch { return []; }
}
export function useCatalogFilters(trainerId: string) {
  const [equipment, setEquipment] = useState('all');
  const [scope, setScope] = useState<CatalogScope>('all');
  const [recent, setRecent] = useState(()=>({trainerId, ids:loadRecent(trainerId)}));
  const recentIds = useMemo(()=>new Set(recent.trainerId===trainerId ? recent.ids : loadRecent(trainerId)),[recent,trainerId]);
  function markRecent(id: string) {
    if (!trainerId) return;
    const ids = [id,...loadRecent(trainerId).filter(previous=>previous!==id)].slice(0,40);
    try { localStorage.setItem(key(trainerId),JSON.stringify(ids)); } catch { /* local storage unavailable */ }
    setRecent({trainerId,ids});
  }
  return {equipment,setEquipment,scope,setScope,recentIds,markRecent};
}
