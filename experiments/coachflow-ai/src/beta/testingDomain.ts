import {randomUUID} from 'node:crypto';
import {createComplexScenario} from '../server/complexComparison.ts';
export const owner='11111111-1111-4111-a111-111111111111',clientId='22222222-2222-4222-a222-222222222222';
/** Offline RLS/atomic-RPC fixture. No network, secrets or production data. */
export class Database {
 rows:Record<string,any[]>={clients:[{id:clientId,trainer_id:owner,first_name:'Андрей',last_name:'Тестовый',goal:'Сила',notes:'',limitations:'',weight:80,is_active:true}],exercise_library:createComplexScenario().data.catalog.map(e=>({id:e.id,name:e.name,muscle_group:e.muscleGroup,equipment:e.equipment,pattern:e.pattern,goal:e.goal,variation_type:e.variationType,is_archived:false})),workouts:[],workout_templates:[],client_measurements:[]};
 writes=0;failNext=false;
 from(table:string){let rows=this.rows[table]??[],write:(()=>void)|undefined,single=false;const filters:Array<(r:any)=>boolean>=[];
  const q:any={select:()=>q,in:(k:string,v:unknown[])=>{filters.push(r=>v.includes(r[k]));return q;},eq:(k:string,v:unknown)=>{filters.push(r=>r[k]===v);return q;},order:()=>q,limit:()=>q,or:()=>q,
   insert:(value:any)=>{write=()=>{this.writes++;this.rows[table].push({...value,workout_template_exercises:[]});rows=[value];};return q;},
   update:(value:any)=>{write=()=>{this.writes++;rows=rows.filter(r=>filters.every(fn=>fn(r)));rows.forEach(r=>Object.assign(r,value));};return q;},single:()=>{single=true;return q;},maybeSingle:()=>{single=true;return q;},
   then:(resolve:(r:unknown)=>void)=>{if(write)write();const data=rows.filter(r=>filters.every(fn=>fn(r)));resolve({data:structuredClone(single?data[0]:data),error:null});},
  };return q;
 }
 async rpc(name:string,args:any){if(name==='list_my_clients')return{data:structuredClone(this.rows.clients.filter(c=>c.trainer_id===owner&&c.is_active)),count:this.rows.clients.length,error:null};if(name==='get_workout_edit_snapshot'){const w=this.rows.workouts.find(w=>w.id===args.p_workout_id&&w.trainer_id===owner);return{data:structuredClone(w??null),error:w?null:{code:'42501'}};}
  if(name!=='mutate_workout_atomic')throw Error('Unknown RPC');if(this.failNext){this.failNext=false;throw Error('Connection lost');}
  const payload=args.p_payload;let w=this.rows.workouts.find(w=>w.id===args.p_workout_id&&w.trainer_id===owner);
  if(args.p_workout_id&&(!w||w.edit_revision!==args.p_expected_revision))return{data:null,error:{code:'PT409'}};
  if(args.p_command==='plan'){
   if(!this.rows.clients.some(c=>c.id===payload.client_id&&c.trainer_id===owner))return{data:null,error:{code:'42501'}};
   if(!w){w={id:randomUUID(),trainer_id:owner,client_id:payload.client_id,status:'scheduled',workout_exercises:[]};this.rows.workouts.push(w);}
   const old=w.workout_exercises;Object.assign(w,{name:payload.name,scheduled_date:payload.scheduled_date,scheduled_time:payload.scheduled_time});
   w.workout_exercises=payload.entries.map((e:any,i:number)=>{const prev=old.find((v:any)=>v.id===e.workout_exercise_id),id=prev?.id??randomUUID();return{id,exercise_id:e.exercise_id,order_index:i,prescribed_sets:e.sets,prescribed_reps:e.reps,prescribed_weight:e.weight,prescribed_rpe:e.rpe,rest_seconds:e.rest_seconds,weight_unit:e.weight_unit,measurement_type:e.measurement_type,notes:prev?.notes??'',group_slot_id:null,group_slot:null,workout_exercise_sets:Array.from({length:e.sets},(_,j)=>prev?.workout_exercise_sets[j]??{id:randomUUID(),workout_exercise_id:id,set_number:j+1,weight:e.initial_sets?.[j]?.weight??e.weight,reps:e.initial_sets?.[j]?.reps??e.reps,duration_seconds:e.initial_sets?.[j]?.duration_seconds??e.duration_seconds,rpe:null,variation_value:null,completed:false})};});
  }else if(args.p_command==='snapshot'){
   for(const e of w.workout_exercises)for(const s of e.workout_exercise_sets){const v=payload.sets.find((v:any)=>v.id===s.id);if(!v)throw Error('Incomplete snapshot');Object.assign(s,v);}if(payload.finish)w.status='completed';
  }else if(args.p_command==='patch_note'){w.workout_exercises.find((e:any)=>e.id===payload.exercise_id).notes=payload.notes;}
  else if(args.p_command==='reschedule'){w.scheduled_date=payload.scheduled_date;w.scheduled_time=payload.scheduled_time;}
  else if(args.p_command==='unschedule'){w.scheduled_date=null;w.scheduled_time=null;}
  else throw Error('Unsupported mock command');
  this.writes++;w.edit_revision=randomUUID();w.updated_at=new Date().toISOString();return{data:{workout_id:w.id,operation_id:args.p_operation_id,applied_revision:w.edit_revision,replayed:false,result:{},snapshot:structuredClone(w)},error:null};
 }
}
