import {createHash} from 'node:crypto';
import type {BetaState} from './storage.ts';
import type {MvpCheckpoint} from '../mvp/service.ts';
import {initialBetaState} from './storage.ts';
import {initialDomainState} from './domain.ts';
import {stableJson} from '../mvp/luna/runtime.ts';
export const RECORD_TABLES=['conversations','messages','operations','steps','drafts','usage','reservations','credit_lots','credit_ledger','diagnostics','versions','context','workout_links'] as const;
export type RecordKind=typeof RECORD_TABLES[number];
export interface AiRecord {kind:RecordKind;key:string;conversation:string|null;operation:string|null;value:any;revision?:number}
export const checksum=(v:unknown)=>createHash('sha256').update(stableJson(v)).digest('hex');
export function compactResult(v:any,operationId:string,before?:any){
 if(!v?.chat||!v.conversation)return v;
 const {messages,...chat}=v.chat,previous=new Set((before?.chat?.messages??messages.slice(0,-2)).map((m:any)=>m.id)),visible=new Set(messages.slice(-2).flatMap((m:any)=>[...(m.drafts??[]).map((d:any)=>d.id),...(m.draft?[m.draft.id]:[])])),drafts=new Map(before?.conversation?.drafts?.map((d:any)=>[d.id,d.revision])??v.conversation.drafts.filter((d:any)=>!visible.has(d.id)).map((d:any)=>[d.id,d.revision]));
 const oldSaved=new Map((before?.saved??[]).map((s:any)=>[s.draftId,stableJson(s)]));
 return{kind:'operation-result',operationId,conversationId:chat.id,chat,messages:messages.filter((m:any)=>!previous.has(m.id)),drafts:v.conversation.drafts.filter((d:any)=>drafts.get(d.id)!==d.revision),conversationRevision:v.conversation.revision,credits:v.credits,saved:v.saved.filter((s:any)=>before?oldSaved.get(s.draftId)!==stableJson(s):visible.has(s.draftId))};
}
/** One row per entity/version. No diagnostics are needed to decode operational state. */
export function encodeState(state:BetaState,operationId?:string,options:{legacy?:boolean}={}):AiRecord[]{
 const rows:AiRecord[]=[];
 const requestOperations=new Map<string,string>();for(const cp of [state.fieldApp,state.app])for(const [id,q]of cp?.quotes??[]){const execution=[q.intent.planningId,'quote-'+id].find(key=>cp?.operations.some(([op])=>op===key))??q.intent.planningId??id;if(q.planningRequestId)requestOperations.set(q.planningRequestId,execution);}
 const parent=(r:any)=>operationId??requestOperations.get(r?.userRequestId??r?.requestId)??r?.userRequestId??r?.requestId??null;
 const put=(kind:RecordKind,key:string,value:unknown,conversation:string|null=null,operation:string|null=operationId??null)=>rows.push({kind,key,conversation,operation,value:structuredClone(value)});
 const draft=(prefix:string,d:any,conversation:string)=>{const key=prefix+d.id+':'+d.revision;put('drafts',key,d,conversation);return key;};
 for(const [namespace,cp]of [['field',state.fieldApp],['app',state.app]] as const){if(!cp)continue;const prefix=namespace+':';
  for(const [id,chat]of cp.chats){const c=prefix+id,{messages,...meta}=chat,session=cp.sessions.find(s=>s.snapshot.id===id);
   const refs=session?.snapshot.drafts.map(d=>draft(prefix,d,c))??[];
   put('conversations',c,{chat:meta,snapshot:session?{id,revision:session.snapshot.revision,draftRefs:refs}:null},c);
   for(const [i,m]of messages.entries()){const {draft:d,drafts,...rest}=m;put('messages',c+':chat:'+m.id,{channel:'chat',sequence:i,message:rest,...(d?{draftRef:draft(prefix,d,c)}:{}),...(drafts?{draftRefs:drafts.map(d=>draft(prefix,d,c))}:{})},c);}
   for(const [i,m]of (session?.snapshot.dialogue??[]).entries())put('messages',c+':dialogue:'+i,{channel:'dialogue',sequence:i,message:m},c);
   for(const version of session?.versions??[])put('versions',prefix+version.requestId,options.legacy?version:{...version,before:{...version.before,drafts:version.before.drafts.filter(d=>version.after.drafts.some(a=>a.id===d.id&&a.revision!==d.revision)),dialogue:[]},after:{...version.after,drafts:version.after.drafts.filter(d=>!version.before.drafts.some(b=>b.id===d.id&&b.revision===d.revision)),dialogue:version.after.dialogue.slice(version.before.dialogue.length)},snapshotKind:'changed-drafts'},c);
  }
  for(const [id,q]of cp.quotes)put('steps',prefix+'quote:'+id,{kind:'quote',data:q},prefix+q.intent.conversationId);
  for(const [id,p]of cp.planning)put('steps',prefix+'planning:'+id,{kind:'planning',data:p},p.quote?prefix+p.quote.intent.conversationId:null,id);
  for(const [id,o]of cp.operations){const v:any=o;put('operations',prefix+id,{...o,result:compactResult(v.result,id)},v.result?.chat?.id?prefix+v.result.chat.id:null,id);if(options.legacy)put('diagnostics','legacy-operation:'+prefix+id,{name:'legacy-operation/'+prefix+id,data:o},null,id);}
  for(const u of cp.usage)put('usage',prefix+'local:'+u.requestId,{local:true,data:u});
  for(const e of cp.creditEvents as any[])put('steps',prefix+'credit-event:'+e.id,{kind:'credit-event',data:e});
  for(const w of cp.store.workouts){const ref=draft(prefix,w.aiMetadata,prefix+(cp.sessions.find(s=>s.snapshot.drafts.some(d=>d.id===w.draftId))?.snapshot.id??''));const {workout_exercises,...snapshot}=w.snapshot;void workout_exercises;
   put('workout_links',prefix+w.snapshot.id,{...w,snapshot:{...snapshot,workout_exercises:[]},aiMetadata:undefined,draftRef:ref},rows.find(r=>r.kind==='drafts'&&r.key===ref)?.conversation??null);
  }
 }
 for(const [key,value]of Object.entries(state.domain?.operations??{}))put('steps','domain:'+key,{kind:'domain',data:value},'field:'+key.split(':')[0]);
 for(const r of state.domain?.rules??[])put('context','rule:'+r.id,{kind:'rule',data:r});
 for(const a of state.domain?.clientAliases??[])put('context','alias:'+checksum(a),{kind:'alias',data:a});
 for(const id of state.domain?.syntheticClientIds??[])put('context','synthetic:'+id,{kind:'synthetic',data:id});
 for(const [id,r]of Object.entries(state.domain?.reviews??{}))put('context','review:'+id,{kind:'review',id,data:r});
 for(const e of state.budget.entries){const {active,...v}=e as typeof e&{active?:boolean};void active;const requestId=e.id.replace(/:overage$/,'').split(':').at(-1);put('reservations',e.id,v,null,parent(state.receipts.find(r=>r.requestId===requestId)));}
 for(const [index,r]of state.receipts.entries()){put('usage',r.requestId,{local:false,data:r},null,parent(r));put('diagnostics',(options.legacy?'legacy-receipt-event:'+index+':':'receipt-history:')+r.requestId+':'+checksum(r),{name:'receipt-history/'+r.requestId,data:r},null,parent(r));}
 const wallet=state.wallet??state.fieldApp?.wallet??state.app?.wallet;
 for(const lot of wallet?.lots??[])put('credit_lots',lot.id,lot);
 for(const [key,value]of wallet?.holds??[])put('credit_ledger',key,value,null,key);
 for(const [name,value]of Object.entries(state.artifacts))put('diagnostics',name+':'+checksum(value),{name,data:value});
 return [...new Map(rows.map(r=>[r.kind+'\0'+r.key,r])).values()];
}
export function stateMetadata(state:BetaState){const meta=(cp:MvpCheckpoint|null|undefined)=>cp?{version:cp.version,instanceId:cp.instanceId,mode:cp.mode,providerRevision:cp.providerRevision}:null;return{version:1,authorization:state.authorization,featureDisabled:state.featureDisabled??false,field:meta(state.fieldApp),app:meta(state.app),period:(state.wallet??state.fieldApp?.wallet??state.app?.wallet)?.period};}
export function decodeState(meta:any,records:AiRecord[],ceiling:number):BetaState{
 const s=initialBetaState();s.authorization=meta.authorization;s.featureDisabled=meta.featureDisabled;s.budget={ceilingMicros:ceiling,entries:records.filter(r=>r.kind==='reservations').map(r=>r.value)};
 const select=(kind:RecordKind)=>records.filter(r=>r.kind===kind),wallet:any={version:1,period:meta.period,lots:select('credit_lots').map(r=>r.value),holds:select('credit_ledger').map(r=>[r.key,r.value])};s.wallet=wallet;
 const refs=new Map(select('drafts').map(r=>[r.key,r.value]));const get=(key:string)=>{const value=refs.get(key);if(!value)throw Error('Missing durable AI draft');return structuredClone(value);};
 for(const n of ['field','app']as const){if(!meta[n])continue;const prefix=n+':',cp:any={...meta[n],store:{version:1,clients:[],workouts:[]},wallet,chats:[],sessions:[],quotes:[],operations:[],planning:[],usage:[],creditEvents:[]};
  for(const c of select('conversations').filter(r=>r.key.startsWith(prefix))){const value=c.value,chat={...value.chat,messages:select('messages').filter(r=>r.conversation===c.key&&r.value.channel==='chat').sort((a,b)=>a.value.sequence-b.value.sequence).map(r=>({...r.value.message,...(r.value.draftRef?{draft:get(r.value.draftRef)}:{}),...(r.value.draftRefs?{drafts:r.value.draftRefs.map(get)}:{})}))};cp.chats.push([chat.id,chat]);
   if(value.snapshot)cp.sessions.push({snapshot:{id:chat.id,revision:value.snapshot.revision,drafts:value.snapshot.draftRefs.map(get),dialogue:select('messages').filter(r=>r.conversation===c.key&&r.value.channel==='dialogue').sort((a,b)=>a.value.sequence-b.value.sequence).map(r=>r.value.message)},versions:[]});
  }
  for(const r of select('steps').filter(r=>r.key.startsWith(prefix))){const {kind,data}=r.value;if(kind==='quote')cp.quotes.push([r.key.slice((prefix+'quote:').length),data]);if(kind==='planning')cp.planning.push([r.key.slice((prefix+'planning:').length),data]);if(kind==='credit-event')cp.creditEvents.push(data);}
  cp.operations=select('operations').filter(r=>r.key.startsWith(prefix)&&r.value.signature).map(r=>[r.key.slice(prefix.length),r.value]);
  cp.store.workouts=select('workout_links').filter(r=>r.key.startsWith(prefix)).map(r=>{const {draftRef,...v}=r.value;return{...v,aiMetadata:get(draftRef)};});
  if(n==='field')s.fieldApp=cp;else s.app=cp;
 }
 s.domain=initialDomainState();for(const r of select('steps'))if(r.value.kind==='domain')s.domain.operations[r.key.slice(7)]=r.value.data;
 for(const r of select('context')){const {kind,data,id}=r.value;if(kind==='rule')s.domain.rules.push(data);if(kind==='alias')(s.domain.clientAliases??=[]).push(data);if(kind==='synthetic')s.domain.syntheticClientIds.push(data);if(kind==='review')(s.domain.reviews??={})[id]=data;}
 s.receipts=select('usage').filter(r=>!r.value.local).map(r=>r.value.data);return s;
}
