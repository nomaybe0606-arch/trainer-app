import { useEffect, useState, type ReactNode } from 'react';
import { getNativeRuntime, markNativeReady } from '../lib/nativeRuntime';
export default function NativeStartupReady({children}:{children:ReactNode}) {
  const [ready,setReady]=useState(!getNativeRuntime());
  const [failed,setFailed]=useState(false);
  useEffect(() => { let current=true;void markNativeReady().then(()=>{if(current)setReady(true);}).catch(()=>{if(current)setFailed(true);});return()=>{current=false;}; }, []);
  return <>
    <div ref={node=>{node?.toggleAttribute('inert',!ready);}}>{children}</div>
    {!ready&&<div className="fixed inset-0 z-[2000] flex items-center justify-center bg-white" role="status">{failed?'Ожидание безопасного восстановления приложения. Данные сохранены.':'Проверяем запуск CoachMate…'}</div>}
  </>;
}
