import {useEffect,useRef,useSyncExternalStore} from 'react';
import type {ScreenContext} from '../../experiments/coachflow-ai/src/mvp/interaction.ts';
type Workspace={trainerId:string;context:ScreenContext};
let current:Workspace|null=null;let publisher:symbol|null=null;const listeners=new Set<()=>void>();
const publish=()=>listeners.forEach(fn=>fn());
/** Only screen identifiers and edit status, never form contents or personal details. */
export function usePublishAiContext(trainerId:string,context:ScreenContext){
 const token=useRef(Symbol('screen'));
 const {screen,clientId,workoutId,date,time,editorDirty}=context;
 useEffect(()=>{const owner=token.current;publisher=owner;current={trainerId,context:{screen,clientId,workoutId,date,time,editorDirty}};publish();return()=>{if(publisher===owner){current=null;publisher=null;publish();}};},[trainerId,screen,clientId,workoutId,date,time,editorDirty]);
}
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
export function useAiWorkspaceContext(trainerId:string){const value=useSyncExternalStore(subscribe,()=>current,()=>null);return value?.trainerId===trainerId?value.context:null;}
export function useAiDomainUpdates(trainerId:string,callback:()=>Promise<void>){
 const handler=useRef(callback);handler.current=callback;
 useEffect(()=>{const update=(event:Event)=>{if((event as CustomEvent).detail?.trainerId===trainerId)void handler.current().catch(()=>{console.warn('AI workspace refresh unavailable');});};window.addEventListener('cf-ai-domain-updated',update);return()=>window.removeEventListener('cf-ai-domain-updated',update);},[trainerId]);
}
