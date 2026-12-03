import {useCallback,useEffect,useState,useRef,useMemo} from 'react';
import {Capacitor} from '@capacitor/core';
import {useQueryClient} from '@tanstack/react-query';
import {supabase} from '../lib/supabase';
import {protectedFetch} from '../lib/updateSafety';
import type {Screen,NavData} from '../lib/types';
import Chat from '../../experiments/coachflow-ai/ui/Chat.tsx';
import type {Bootstrap,ChatMode} from '../../experiments/coachflow-ai/ui/Chat.tsx';
import DigitalPet from '../../experiments/coachflow-ai/ui/DigitalPet.tsx';
import ProgramCard from '../../experiments/coachflow-ai/ui/ProgramCard.tsx';
import type {ScreenContext} from '../../experiments/coachflow-ai/src/mvp/interaction.ts';
import {toLocalDateValue} from '../lib/localCalendarDate';
import './assistant.css';
import {useAiWorkspaceContext} from '../lib/aiWorkspaceContext';
import {AiRequestError,createAiTransport} from '../lib/aiTransport';
import type {AiStreamOptions} from '../lib/aiTransport';
const safeFetch=protectedFetch(fetch);
const contexts:Partial<Record<Screen,ScreenContext['screen']>>={dashboard:'dashboard',clients:'clients',client:'client','workout-builder':'builder',progression:'active',ai:'ai'};
/** Domain reads/writes stay server-side; the browser passes only its current screen context. */
export default function BetaAssistant({trainerId,screen,data,onAvailable,onNavigate}:{trainerId:string;screen:Screen;data:NavData;onAvailable:(value:boolean)=>void;onNavigate:(screen:Screen,data?:Record<string,string>)=>void}){
 const queryClient=useQueryClient(),workspace=useAiWorkspaceContext(trainerId);const [domain,setDomain]=useState(false);
 const [available,setAvailable]=useState(false),[mode,setMode]=useState<ChatMode>('hidden'),[boot,setBoot]=useState<Bootstrap|null>(null),[preview,setPreview]=useState<ScreenContext|null>(null);
 const previewDialog=useRef<HTMLDialogElement>(null),retainedContext=useRef<ScreenContext|null>(null);
 useEffect(()=>{if(preview&&!previewDialog.current?.open)previewDialog.current?.showModal();},[preview]);
 const refreshedOperations=useRef(new Set<string>());
 const transport=useMemo(()=>createAiTransport(supabase.auth,trainerId,safeFetch),[trainerId]);
 const request=useCallback(async(path:string,body?:unknown,options?:AiStreamOptions)=>{let result;try{result=await transport(path,body,options);}catch(e){if(e instanceof AiRequestError&&e.kind==='access'){setAvailable(false);onAvailable(false);}throw e;}
  if(typeof result.syntheticOnly==='boolean')setDomain(!result.syntheticOnly);
  const value=path.startsWith('operations/')?result.result:result,last=(value?.messages??value?.chat?.messages)?.at(-1),changed=result.progress?.some((r:{success:boolean;savedId?:string})=>r.success&&r.savedId)||last?.clientCreatedId||last?.results?.some((r:{success:boolean;action:string;savedId?:string})=>r.success&&(r.savedId||!['find_clients','client_history','schedule_list','free_slots','prepare_training'].includes(r.action))),operationId=['execute','submit'].includes(path)?(body as {operationId?:string})?.operationId:path.startsWith('operations/')?path.slice('operations/'.length):body!==undefined&&/confirm-(?:client|workouts)$/.test(path)?path+':'+JSON.stringify(body):undefined;
  if(changed&&operationId&&!refreshedOperations.current.has(operationId)){refreshedOperations.current.add(operationId);void queryClient.invalidateQueries({predicate:q=>q.queryKey[1]===trainerId&&['clients','workouts','measurements','schedule-slots'].includes(String(q.queryKey[0]))}).catch(()=>undefined);window.dispatchEvent(new CustomEvent('cf-ai-domain-updated',{detail:{trainerId}}));}return result;
 },[trainerId,onAvailable,queryClient,transport]);
 useEffect(()=>{if(Capacitor.isNativePlatform()){onAvailable(false);return;}let active=true;const check=async()=>{try{const status=await request('status');if(active){setAvailable(status.enabled===true);onAvailable(status.enabled===true);}}catch{/* A transport failure does not revoke a previously verified beta grant. */}};void check();const timer=setInterval(()=>void check(),30000);window.addEventListener('focus',check);window.addEventListener('online',check);return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',check);window.removeEventListener('online',check);};},[request,onAvailable]);
 useEffect(()=>{if(screen==='ai')setMode('full');else setMode(m=>m==='full'?'hidden':m);},[screen]);
 const today=toLocalDateValue(new Date());
 const context=useMemo<ScreenContext>(()=>({screen:contexts[screen]??'ai',date:data.scheduledDate??today,...(domain?{clientId:data.clientId,workoutId:data.workoutId,time:data.scheduledTime,...(screen==='ai'?retainedContext.current??{}:workspace??{}),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone}: {})}),[screen,data,today,domain,workspace]);
 useEffect(()=>{if(screen!=='ai')retainedContext.current=context;},[screen,context]);
 if(!available)return null;
 if(!contexts[screen]&&mode==='hidden')return null;
 const changeMode=(next:ChatMode)=>{if(next==='full'){retainedContext.current=context;onNavigate('ai');setMode('full');}else{setMode(next);if(screen==='ai')onNavigate('dashboard');}};
 const names=new Map(boot?.catalog.map(e=>[e.id,e.name])),workout=boot?.workouts.find(w=>w.snapshot.id===preview?.workoutId),client=boot?.clients.find(c=>c.id===preview?.clientId),card=boot?.clientCards.find(c=>c.id===preview?.clientId);
 return <div className="cf-ai-beta" key={trainerId}>
  {mode==='hidden'&&<DigitalPet onOpen={()=>setMode('mini')}/>}
  <Chat production mode={mode} context={context} request={request} storagePrefix={'cf-ai-beta-'+trainerId+(domain?'-field':'')} onMode={changeMode} onData={setBoot} onNavigate={c=>{if(!domain){setPreview(c);return;}const target:Screen=c.screen==='client'?'client':c.workoutId?(c.screen==='active'?'progression':'workout-builder'):'dashboard';onNavigate(target,{...(c.clientId?{clientId:c.clientId}:{}),...(c.workoutId?{workoutId:c.workoutId}:{}),...(c.date?{scheduledDate:c.date}:{})});}} notice={domain?'Закрытая бета. Команды изменяют ваши карточки и тренировки. Данные для модели передаются с псевдонимами; итоговые назначения проверяет тренер.':'Закрытая бета · только вымышленные клиенты. Реальные карточки и результаты не передаются.'}/>
  {preview&&<dialog ref={previewDialog} className="ai-beta-preview" aria-label="Сохранённые тестовые данные" onCancel={()=>setPreview(null)}><button className="ai-secondary" onClick={()=>setPreview(null)}>Закрыть</button><h3>{client?.alias??'Тестовая программа'}</h3>{workout?<ProgramCard draft={workout.program} name={client?.alias??'Вымышленный клиент'} names={names} current savedId={workout.snapshot.id} busy={false} onSave={()=>undefined} onOpen={()=>undefined}/>:<><p>{card?.goal??'Данные вымышленного клиента'}</p><p>{card?.limitations}</p><p>{card?.notes}</p><p>Сохранено в изолированном пространстве беты, без записи в рабочие карточки CoachMate.</p></>}</dialog>}
 </div>;
}
