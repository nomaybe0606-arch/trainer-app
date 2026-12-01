import fs from 'node:fs/promises';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {WorkoutEditSession} from '../../../../src/lib/workoutEditSession.ts';
import type {WorkoutDetail} from '../../../../src/lib/workoutDetail.ts';
import {workoutPlanPayload} from '../../../../src/lib/workoutPlanPayload.ts';
import {createClientWithTransport} from '../../../../src/lib/clientCreation.ts';
import type {ClientInsert} from '../../../../src/lib/clientCreation.ts';
import {toCoachFlowPreview,toCoachFlowReviewedPreview} from '../coachflowBridge.ts';
import type {ExplainedDraft} from '../server/programV3.ts';
import type {Principal} from '../server/ports.ts';
export interface SavedWorkout {key:string;draftId:string;draftRevision:number;snapshot:WorkoutDetail;aiMetadata:ExplainedDraft}
export interface SavedClient {key:string;id:string;row:ClientInsert}
interface State {version:1;clients:SavedClient[];workouts:SavedWorkout[]}
/** Local synthetic storage; same client creation command and WorkoutEditSession/M44 payload as the app. */
export class LocalMvpStore {
 state:State={version:1,clients:[],workouts:[]};readonly file:string|null;
 constructor(file:string|null){this.file=file;}
 async load(){if(!this.file)return;try{const value=JSON.parse(await fs.readFile(this.file,'utf8'));if(value.version!==1||!Array.isArray(value.clients)||!Array.isArray(value.workouts))throw Error('Invalid local MVP store');this.state=value;}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}
 private async persist(){if(!this.file)return;await fs.mkdir(dirname(this.file),{recursive:true});await fs.writeFile(this.file+'.tmp',JSON.stringify(this.state,null,2),{mode:0o600});await fs.rename(this.file+'.tmp',this.file);}
 async createClient(p:Principal,key:string,input:Parameters<typeof createClientWithTransport>[0]){
  const prior=this.state.clients.find(c=>c.key===key);if(prior){if(prior.row.trainer_id!==p.trainerId)throw Error('Client owner mismatch');return structuredClone(prior);}
  return createClientWithTransport(input,{trainerId:p.trainerId,authorize:async()=>{if(p.trainerId!=='demo-trainer')throw Error('Local trainer required');},insert:async row=>{
   const id='demo-client-new'+randomUUID().replace(/-/g,'').replace(/[0-9]/g,n=>String.fromCharCode(103+Number(n)));
   const record={key,id,row};const next={...this.state,clients:[...this.state.clients,record]};const old=this.state;this.state=next;
   try{await this.persist();}catch(e){this.state=old;throw e;}return structuredClone(record);
  }});
 }
 async saveWorkout(p:Principal,key:string,draft:ExplainedDraft,options:{time?:string|null;confirmedWarnings?:boolean}={}){
  if(p.trainerId!=='demo-trainer')throw Error('Local trainer required');
  const prior=this.state.workouts.find(w=>w.draftId===draft.id);
  if(prior?.key===key)return structuredClone(prior);
  const preview=options.confirmedWarnings?toCoachFlowReviewedPreview(draft,{draftId:draft.id,revision:draft.revision}):toCoachFlowPreview(draft);preview.plan.scheduledTime=options.time??prior?.snapshot.scheduled_time??null;
  // Never flatten a model's superset/circuit or substitute fixed rest defaults in a save.
  if(draft.exercises.some(e=>e.trainingFormat.kind!=='straight'))throw Error('Сохранение групповых форматов пока недоступно в локальном MVP. Назначение не изменено.');
  const storageMap=new Map<string,string>(),storage={getItem:(k:string)=>storageMap.get(k)??null,setItem:(k:string,v:string)=>{storageMap.set(k,v);},removeItem:(k:string)=>{storageMap.delete(k);}};
  const session=new WorkoutEditSession(p.trainerId,prior?.snapshot.id??null,undefined,storage);
  if(prior)session.initialize(prior.snapshot);
  let saved:SavedWorkout|undefined;
  await session.execute('plan',workoutPlanPayload(preview.plan),async operation=>{
   const payload=operation.payload as ReturnType<typeof workoutPlanPayload>,id=prior?.snapshot.id??randomUUID(),revision=randomUUID();
   if(operation.command!=='plan'||payload.measurement_version!==1||payload.client_id!==draft.clientId)throw Error('Invalid local save command');
   const snapshot:WorkoutDetail={id,trainer_id:p.trainerId,client_id:payload.client_id,edit_revision:revision,template_id:null,name:payload.name,status:'planned',scheduled_date:payload.scheduled_date,scheduled_time:payload.scheduled_time,updated_at:new Date().toISOString(),
    workout_exercises:payload.entries.map((e,i)=>{const exerciseId=randomUUID();return{id:exerciseId,exercise_id:e.exercise_id,order_index:i,prescribed_sets:e.sets,prescribed_reps:e.reps,prescribed_rpe:null,rest_seconds:e.rest_seconds,notes:null,group_slot_id:null,continuation_index:0,round_offset:0,group_slot:null,exercise:null,weight_unit:e.weight_unit as 'kg'|'lb',measurement_type:e.measurement_type as 'reps'|'time',prescribed_weight:e.weight,prescribed_duration_seconds:e.duration_seconds,
     workout_exercise_sets:(e.initial_sets??[]).map((s,j)=>({id:randomUUID(),workout_exercise_id:exerciseId,set_number:j+1,weight:s.weight,reps:s.reps,duration_seconds:s.duration_seconds,rpe:null,variation_value:s.variation_value??null,completed:false}))};})};
   saved={key,draftId:draft.id,draftRevision:draft.revision,snapshot,aiMetadata:structuredClone(draft)};
   const old=this.state;this.state={...old,workouts:[...old.workouts.filter(w=>w.draftId!==draft.id),saved]};
   try{await this.persist();}catch(e){this.state=old;throw e;}
   return{workout_id:id,operation_id:operation.operationId,applied_revision:revision,replayed:false,result:{},snapshot};
  });
  return structuredClone(saved!);
 }
}
