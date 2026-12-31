import type { CatalogLoadState } from '../lib/catalogLoadState';
export default function CatalogLoadNotice({state='ready',onRetry,hasResults=false}:{state?:CatalogLoadState;onRetry?:()=>void;hasResults?:boolean}) {
  if(state==='ready')return null;
  if(state==='loading')return hasResults?null:<p role="status" className="p-4 text-center text-sm text-gray-500">Загружаем упражнения…</p>;
  return <div role="status" className="px-4 py-3 text-center text-sm text-gray-600" data-catalog-load-state={state}>
    <p>{state==='offline'?'Нет соединения.': 'Не удалось загрузить каталог.'}{hasResults?' Показаны ранее загруженные упражнения.':''}</p>
    {onRetry&&<button type="button" className="btn-ghost min-h-11 mt-1 text-primary-600" onClick={onRetry}>Повторить загрузку</button>}
  </div>;
}
