import type {SupabaseClient} from '@supabase/supabase-js';
import type {BetaDatabase,BetaRow} from './server.ts';
import {BetaLunaStorage} from './storage.ts';import type {BetaState} from './storage.ts';
import {encodeState,decodeState,stateMetadata,checksum,compactResult} from './records.ts';import type {AiRecord} from './records.ts';
import {LUNA_TEST_POLICY,stableJson} from '../mvp/luna/runtime.ts';
import {domainId} from './domain.ts';import {randomUUID} from 'node:crypto';
export class ConcurrentLunaStorage extends BetaLunaStorage {
 override async reserve(id:string,micros:number){const b=await this.snapshot(),overage=id.endsWith(':overage');
  if(!Number.isSafeInteger(micros)||micros<=0||b.entries.some(e=>e.id===id)||b.usedMicros+micros>b.ceilingMicros||!overage&&(b.entries.some(e=>e.status==='uncertain'||e.status==='reserved'&&(e as any).active!==true)||b.entries.filter(e=>!e.id.endsWith(':overage')).length>=LUNA_TEST_POLICY.maxRequests)||overage&&!b.entries.some(e=>e.id===id.slice(0,-8)&&e.status==='reserved'))throw Error('AI financial limit/replay rejected');
  this.state.budget.entries.push({id,reservedMicros:micros,status:'reserved',at:new Date().toISOString(),active:true} as any);await this.flush();
 }
}
/** Request-scoped unit of work. Only changed entity rows cross the database boundary. */
export class RelationalDatabase implements BetaDatabase {
 readonly db:SupabaseClient;owner='';token='';operation='';conversation:string|null=null;writing=false;path='';
 rows:AiRecord[]=[];headers:Array<{id:string;title:string}>=[];state!:BetaState;metadata:any;
 private baseline=new Map<string,AiRecord>();private initialView:any;private finalResult:any;private sequence=0;private heldEntities=new Set<string>();
 metrics={reads:0,writes:0,writeBytes:0,changedRows:0,readBytes:0};
 constructor(db:SupabaseClient){this.db=db;}
 private async rpc(name:string,args:Record<string,unknown>){const started=performance.now(),{data,error}=await this.db.rpc(name,args);if(error)throw new Error('AI storage operation failed',{cause:error});if(name.includes('read')||name.includes('open')){this.metrics.reads++;this.metrics.readBytes+=Buffer.byteLength(JSON.stringify(data));}else this.metrics.writes++;void started;return data;}
 async open(owner:string,token:string,path:string,body:any,preferred:string,writing:boolean):Promise<BetaRow>{
  this.owner=owner;this.token=token;this.path=path;this.writing=writing;
  const c=/^conversations\/([-a-zA-Z0-9]+)/.exec(path)?.[1];this.conversation=body.conversationId??c??(preferred||null);
  this.operation=body.operationId??body.planningId??(/^(?:planning|operations)\/(.+)$/.exec(path)?.[1])??('request-'+token);
  if(path.includes('/confirm-'))this.operation='save-'+checksum({path,body}).slice(0,40);
  if(!/^[-a-zA-Z0-9]{10,100}$/.test(this.operation))throw Error('Invalid operation identifier');
  const stepKeys=[...(body.quoteId?['field:quote:'+body.quoteId]:[]),...(body.items??[]).map((i:any)=>'domain:'+this.conversation+':'+i.draftId+':'+i.draftRevision)];
  const reply=await this.rpc('coachflow_ai_open',{p_owner:owner,p_token:token,p_operation:this.operation,p_conversation:this.conversation?'field:'+this.conversation:null,p_action:path,p_write:writing,p_input_hash:checksum({path,body}),p_step_keys:stepKeys});
  this.rows=reply.records;this.metadata=reply.metadata;this.headers=reply.conversations;this.conversation=reply.conversation?.replace(/^field:/,'')??this.conversation;
  this.state=decodeState(this.metadata,this.rows,reply.ceiling);for(const r of this.rows){const before=structuredClone(r);if(before.kind==='reservations')delete before.value.active;this.baseline.set(r.kind+'\0'+r.key,before);}
  return{trainer_id:owner,revision:0,payload:this.state,lease_until:reply.lease_until};
 }
 async read(owner:string){if(owner!==this.owner)throw Error('AI owner mismatch');return{trainer_id:owner,revision:0,payload:this.state};}
 async acquire(owner:string,token:string){if(owner!==this.owner||token!==this.token)throw Error('AI scope mismatch');return{trainer_id:owner,revision:0,payload:this.state};}
 storage(state:BetaState,flush:()=>Promise<void>){return new ConcurrentLunaStorage(state,flush,{deferNonCritical:true});}
 rememberView(view:any){this.initialView=structuredClone(view);}
 finishResult(value:any){this.finalResult=compactResult(value,this.operation,this.initialView);if(this.finalResult.conversationId)this.conversation=this.finalResult.conversationId;return this.finalResult;}
 async locks(keys:string[]){const missing=[...new Set(keys)].filter(k=>!this.heldEntities.has(k)).sort();if(!this.writing||!missing.length)return;await this.rpc('coachflow_ai_lock',{p_owner:this.owner,p_token:this.token,p_operation:this.operation,p_entities:missing});missing.forEach(k=>this.heldEntities.add(k));}
 async status(path:string){
  const root=this.rows.find(r=>r.kind==='operations'&&r.key==='field:'+this.operation),planning=this.rows.find(r=>r.kind==='steps'&&r.key==='field:planning:'+this.operation)?.value.data;
  if(path.startsWith('planning/')&&planning)return planning;
  if(!root)return{status:'not_received',error:'Сервер не принял эту отправку; автоматического повтора не было.'};
  const r=root.value,active=(root as any).active;
  if(r.status==='pending'&&!active){const steps=this.rows.filter(r=>r.kind==='steps'&&r.value.kind==='domain');return this.rpc('coachflow_ai_recover',{p_owner:this.owner,p_operation:this.operation,p_token:randomUUID(),p_receipts:steps.map(s=>({key:s.key,id:domainId(this.owner,s.key.slice(7))}))});}
  return{status:r.status==='confirmation_required'?'completed':r.status,phase:r.phase,progress:r.progress,result:r.result,error:r.error};
 }
 replay(){const r=this.rows.find(r=>r.kind==='operations'&&r.key==='field:'+this.operation)?.value;return r?.status==='completed'||r?.status==='confirmation_required'?r.result:r?.status==='failed'?{kind:'operation-failure',error:r.error??'Эта отправка завершилась ошибкой. Автоматического повтора не было.'}:undefined;}
 async commit(owner:string,token:string,_revision:number,state:BetaState,release:boolean){
  if(owner!==this.owner||token!==this.token||!this.writing)throw Error('AI write scope mismatch');
  const encoded=encodeState(state,this.operation),changes:any[]=[],key=(r:AiRecord)=>r.kind+'\0'+r.key;
  for(const record of encoded){
   if(record.kind==='operations'&&record.key==='field:'+this.operation&&record.value.result)record.value.result=compactResult(record.value.result,this.operation,this.initialView);
   const before=this.baseline.get(key(record));if(before&&stableJson(before.value)===stableJson(record.value))continue;
   if(record.kind==='credit_lots'&&before)continue;
   if(record.kind==='reservations'&&before)record.operation=before.operation;
   const next={...record,conversation:record.conversation??(this.conversation?'field:'+this.conversation:null),expected:before?.revision??null};
   if(record.kind==='credit_ledger'&&!before&&record.value.status!=='held'){changes.push({...next,value:{...record.value,status:'held',settledCredits:undefined}});next.expected=1;}
   changes.push(next);
  }
  const plan=state.fieldApp?.planning.find(([id])=>id===this.operation)?.[1],op=state.fieldApp?.operations.find(([id])=>id===this.operation)?.[1];
  if(!op&&plan){const r=this.baseline.get('operations\0field:'+this.operation);const confirmation=plan.status==='completed'&&plan.quote?.confirmationRequired;
   const value={...(r?.value??{}),owner,status:confirmation?'confirmation_required':plan.status==='failed'?'failed':'pending',phase:'Анализирую запрос',error:plan.error,...(confirmation?{result:{kind:'confirmation',operationId:this.operation,quote:plan.quote}}:{})};
   if(!r||stableJson(r.value)!==stableJson(value))changes.push({kind:'operations',key:'field:'+this.operation,operation:this.operation,conversation:this.conversation?'field:'+this.conversation:null,value,expected:r?.revision??null});
  }
  if(release&&this.finalResult){const index=changes.findIndex(r=>r.kind==='operations'&&r.key==='field:'+this.operation),old=this.baseline.get('operations\0field:'+this.operation),base=index>=0?changes[index]:{kind:'operations',key:'field:'+this.operation,conversation:this.conversation?'field:'+this.conversation:null,operation:this.operation,expected:old?.revision??null,value:old?.value??{owner}};
   const next={...base,value:{...base.value,status:this.finalResult.kind==='confirmation'?'confirmation_required':'completed',result:this.finalResult}};if(index>=0)changes[index]=next;else changes.push(next);
  }
  const metadata=stateMetadata(state),metadataChanged=stableJson(metadata)!==stableJson(this.metadata);
  this.metrics.writeBytes+=Buffer.byteLength(JSON.stringify(changes));this.metrics.changedRows+=changes.length;
  if(!changes.length&&!metadataChanged&&!release)return++this.sequence;
  const revisions=await this.rpc('coachflow_ai_write',{p_owner:owner,p_token:token,p_operation:this.operation,p_changes:changes,p_metadata:metadataChanged?metadata:null,p_release:release});
  for(const r of changes){const revision=revisions[r.kind+':'+r.key];this.baseline.set(key(r),{...r,revision:revision??this.baseline.get(key(r))?.revision});}this.metadata=metadata;this.state=state;return++this.sequence;
 }
}
