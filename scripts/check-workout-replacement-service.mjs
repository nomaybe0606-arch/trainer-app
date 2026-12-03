import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const out=resolve('output/workout-editor-fixes-20261026');mkdirSync(out,{recursive:true});
const calls=[],results=[];let failure=false,empty=false;
const baseline={id:'workout-a',trainer_id:'fixture',edit_revision:'revision-1',workout_exercises:[]};
globalThis.__replacementSdk={rpc(name,payload){calls.push({name,payload});return{abortSignal(signal){assert.ok(signal instanceof AbortSignal);return Promise.resolve({data:empty?null:{workout_id:'workout-a',operation_id:payload.p_operation_id,applied_revision:'revision-2',replayed:false,result:{exercise_id:'row-a'},snapshot:{...baseline,edit_revision:'revision-2'}},error:failure?{message:'Injected transaction rejection',code:'PT403'}:null,status:failure?403:200});}};},from(){throw Error('Unsafe table mutation fallback');}};
const bundle=await build({stdin:{contents:"export {replaceWorkoutExercise,replaceRemainingWorkoutExerciseSets} from './src/lib/workoutService';export {WorkoutEditSession} from './src/lib/workoutEditSession';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'rpc-contract',setup(b){b.onResolve({filter:/\/supabase$/},()=>({path:'sdk',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"export const supabase=globalThis.__replacementSdk;export const getTrainerId=()=> 'fixture';export const ensureTrainerProfile=async()=>{};export const captureTrainerIdentity=()=>({trainerId:'fixture'});export const isTrainerIdentityCurrent=()=>true;",loader:'js'}));}}]});
const file=resolve(out,'replacement-service.mjs');writeFileSync(file,bundle.outputFiles[0].text);const service=await import(pathToFileURL(file).href);
const session=()=>{const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};const s=new service.WorkoutEditSession('fixture','workout-a',null,storage);s.acceptServer(baseline);return s;};
const check=(ok,label)=>{assert(ok,label);results.push({label,status:'PASS'});};
try{
 const snapshot={exerciseId:'library-a',setIds:['s1','s2'],completedSetIds:['s1']};
 await assert.rejects(()=>service.replaceWorkoutExercise('row-a','library-b',snapshot));check(calls.length===0,'No edit baseline means no mutation request');
 await service.replaceWorkoutExercise('row-a','library-b',snapshot,session());
 const first=calls[0];assert.equal(first.name,'mutate_workout_atomic');assert.equal(first.payload.p_workout_id,'workout-a');assert.equal(first.payload.p_expected_revision,'revision-1');assert.ok(first.payload.p_operation_id);assert.equal(first.payload.p_command,'replace');
 assert.deepEqual(first.payload.p_payload,{measurement_version:1,exercise_id:'row-a',replacement_id:'library-b',expected_exercise_id:'library-a',remaining_only:false,order:[],set_ids:['s1','s2'],completed_ids:['s1']});check(true,'All-sets replacement uses one revisioned guarded atomic RPC');
 await service.replaceRemainingWorkoutExerciseSets('row-a','library-b',['row-a','row-c'],snapshot,session());
 check(calls[1].payload.p_payload.remaining_only===true&&calls[1].payload.p_payload.order.join(',')==='row-a,row-c','Remaining-sets RPC preserves mode and reviewed workout order');
 failure=true;await assert.rejects(()=>service.replaceWorkoutExercise('row-a','library-b',snapshot,session()));check(calls.length===3,'Rejected structural RPC is neither replayed nor replaced with table mutations');
 failure=false;empty=true;await assert.rejects(()=>service.replaceWorkoutExercise('row-a','library-b',snapshot,session()));check(calls.length===4,'Missing transaction acknowledgement remains a failure without retry');
}finally{delete globalThis.__replacementSdk;writeFileSync(resolve(out,'replacement-service.json'),JSON.stringify({results},null,2));}
console.log(JSON.stringify(results,null,2));
