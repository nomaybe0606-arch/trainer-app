import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const out=resolve('output/workout-editor-fixes-20261026');mkdirSync(out,{recursive:true});
const calls=[],results=[];let failure=false,empty=false;
globalThis.__replacementSdk={rpc:async(name,payload)=>{calls.push({name,payload});return {data:empty?null:'row-a',error:failure?Error('Injected transaction rejection'):null};},from(){throw Error('Unsafe table mutation fallback');}};
const bundle=await build({stdin:{contents:"export {replaceWorkoutExercise,replaceRemainingWorkoutExerciseSets} from './src/lib/workoutService';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'rpc-contract',setup(b){b.onResolve({filter:/\/supabase$/},()=>({path:'sdk',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"export const supabase=globalThis.__replacementSdk;export const getTrainerId=()=> 'fixture';export const ensureTrainerProfile=async()=>{};export const captureTrainerIdentity=()=>({trainerId:'fixture'});export const isTrainerIdentityCurrent=()=>true;",loader:'js'}));}}]});
const file=resolve(out,'replacement-service.mjs');writeFileSync(file,bundle.outputFiles[0].text);const service=await import(pathToFileURL(file).href);
const check=(ok,label)=>{assert(ok,label);results.push({label,status:'PASS'});};
try{
 const snapshot={exerciseId:'library-a',setIds:['s1','s2'],completedSetIds:['s1']};
 await service.replaceWorkoutExercise('row-a','library-b',snapshot);
 assert.deepEqual(calls[0],{name:'replace_workout_exercise_atomic',payload:{p_workout_exercise_id:'row-a',p_replacement_exercise_id:'library-b',p_expected_exercise_id:'library-a',p_remaining_only:false,p_ordered_workout_exercise_ids:[],p_expected_set_ids:['s1','s2'],p_expected_completed_set_ids:['s1']}});check(true,'All-sets service uses exactly one guarded atomic RPC');
 await service.replaceRemainingWorkoutExerciseSets('row-a','library-b',['row-a','row-c'],snapshot);
 check(calls[1].payload.p_remaining_only===true&&calls[1].payload.p_ordered_workout_exercise_ids.join(',')==='row-a,row-c','Remaining-sets RPC preserves mode and reviewed workout order');
 failure=true;await assert.rejects(()=>service.replaceWorkoutExercise('row-a','library-b',snapshot));check(calls.length===3,'Rejected structural RPC is neither replayed nor replaced with table mutations');
 failure=false;empty=true;await assert.rejects(()=>service.replaceWorkoutExercise('row-a','library-b',snapshot));check(true,'Missing transaction acknowledgement remains a failure');
}finally{delete globalThis.__replacementSdk;writeFileSync(resolve(out,'replacement-service.json'),JSON.stringify({results},null,2));}
console.log(JSON.stringify(results,null,2));
