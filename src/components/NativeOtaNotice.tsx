import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { getNativeRuntime, markNativeReady } from '../lib/nativeRuntime';
import { checkNativeRelease, downloadNativeRelease, applyNativeRelease, type OtaRelease } from '../lib/nativeOta';
import { getUpdateSafetyRevision, getUpdateSafety, subscribeUpdateSafety, hasRetainedWorkoutRecovery } from '../lib/updateSafety';
import { useTrialBusy } from '../lib/trialActivity';
import { canRestartWebApp } from '../lib/webAppUpdate';
export default function NativeOtaNotice({screen,hasDraft=false}:{screen:string;hasDraft?:boolean}) {
  const shell=getNativeRuntime();const [release,setRelease]=useState<OtaRelease|null>(null);
  const [status,setStatus]=useState(''),[downloaded,setDownloaded]=useState(false),[hidden,setHidden]=useState(false),[working,setWorking]=useState(false);
  const workingRef=useRef(false),offeredRef=useRef('');
  const mutating=useIsMutating(),busy=useTrialBusy();
  useSyncExternalStore(subscribeUpdateSafety,getUpdateSafetyRevision);
  const safeRef=useRef<()=>boolean>(()=>false);
  safeRef.current=()=>{
    const forms=[...document.querySelectorAll('input:not([type=hidden]),textarea,[role=dialog],.cf-sheet')].some(el=>el.getClientRects().length>0);
    return !busy&&canRestartWebApp(screen,hasDraft,mutating,forms)&&!hasRetainedWorkoutRecovery(localStorage);
  };
  useEffect(()=>{
    if(!shell||shell.otaEnabled===false)return;let cancelled=false,inFlight=false;

    const check=async()=>{if(inFlight||document.visibilityState!=='visible')return;inFlight=true;try{const next=await checkNativeRelease();if(!cancelled&&next&&offeredRef.current!==next.bundleId){offeredRef.current=next.bundleId;setRelease(next);setDownloaded(false);setHidden(false);}}catch{if(!cancelled)setStatus('Обновления временно недоступны. Текущая версия сохранена.');}finally{inFlight=false;}};
    void markNativeReady().then(check).catch(()=>setStatus('Не удалось подтвердить запуск OTA.'));const timer=window.setInterval(()=>{void check();},60000);
    window.addEventListener('online',check);window.addEventListener('focus',check);
    return()=>{cancelled=true;clearInterval(timer);window.removeEventListener('online',check);window.removeEventListener('focus',check);};
  },[shell]);
  if(!shell||shell.otaEnabled===false)return null;
  const locked=getUpdateSafety().locked;
  const action=async()=>{
    if(workingRef.current||!release)return;workingRef.current=true;setWorking(true);const candidate=release;
    try{
      setStatus(downloaded?'Применяем обновление…':'Загружаем обновление…');
      if(downloaded){await applyNativeRelease(candidate,()=>safeRef.current());}
      else{await downloadNativeRelease(candidate);if(offeredRef.current===candidate.bundleId){setDownloaded(true);setStatus('Обновление загружено. Примените после завершения работы.');}}
    }catch(e){setStatus(e instanceof Error?e.message:'Не удалось обновить приложение.');}
    finally{workingRef.current=false;setWorking(false);}
  };
  return <>
    {shell.environment==='test'&&<div className="fixed left-0 top-0 z-[100] bg-amber-100 px-2 text-[10px] text-amber-950 pointer-events-none">CoachMode Test · {__COACHFLOW_BUILD_ID__.slice(0,8)}</div>}
    {release&&!hidden&&<aside className="cf-update-notice" role="status"><div><strong>Обновление CoachMode</strong><p>{status||'Доступна новая версия интерфейса.'}</p></div><div className="flex gap-2"><button className="btn-primary text-xs" disabled={working||locked||(downloaded&&(!safeRef.current()||(getUpdateSafety().operations>0||getUpdateSafety().blocked)))} onClick={()=>{void action();}}>{downloaded?'Применить':'Загрузить'}</button><button className="btn-ghost text-xs" disabled={working||locked} onClick={()=>setHidden(true)}>Позже</button></div></aside>}
    {locked&&<div className="fixed inset-0 z-[1000] flex items-center justify-center bg-white/95" role="alert">{status||'Применяется обновление…'}</div>}
  </>;
}
