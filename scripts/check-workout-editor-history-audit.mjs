// Real history service/model contracts; network responses are synthetic.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildExerciseHistoryItems} from '../src/lib/exerciseHistoryModel.ts';
const out=resolve('output/workout-editor-audit-20261025');mkdirSync(out,{recursive:true});
const results=[],check=(ok,label)=>{assert(ok,label);results.push({label,status:'PASS'});};
const set=(row,n,weight,variation='wide')=>({workout_exercise_id:row,set_number:n,weight,reps:8,variation_value:variation,completed:true});
const row=(id,exercise_id,order_index,sets)=>({id,exercise_id,order_index,notes:null,workout_exercise_sets:sets});
const workout=(id,rows)=>({id,name:id,scheduled_date:'2026-10-20',completed_at:'2026-10-20T12:00:00Z',workout_exercises:rows});
const repeated=workout('repeated',[row('early','A',0,[set('early',1,40,'narrow'),set('early',2,50,'narrow'),set('early',3,60,'narrow')]),row('late','A',1,[set('late',1,100,'wide')])]);
const model=buildExerciseHistoryItems([repeated])[0];
check(model.lastWeight===100,'Later exercise row wins over earlier row with more sets');
check(JSON.stringify(model.variations.slice().sort())===JSON.stringify(['narrow','wide']),'Mixed parameters are retained instead of selecting one arbitrary value');
const empty=workout('empty',[row('empty','exercise-A',0,[])]);
const older=workout('older',[row('old','exercise-A',0,[set('old',1,88,'medium')])]);
let dataset=[empty,older],reject=false;const queries=[];
globalThis.__historyAudit={from:table=>{const filters=[];let from=0,to=0;const q={abortSignal(signal){assert.ok(signal instanceof AbortSignal);return q;},select(){return q;},eq(k,v){filters.push(['eq',k,v]);return q;},in(k,v){filters.push(['in',k,v]);return q;},neq(k,v){filters.push(['neq',k,v]);return q;},order(k,v){filters.push(['order',k,v]);return q;},range(a,b){from=a;to=b;filters.push(['range',a,b]);return q;},then(r){queries.push({table,filters});return Promise.resolve({data:dataset.slice(from,to+1),error:reject?Error('Injected history failure'):null}).then(r);}};return q;}};
const bundle=await build({stdin:{contents:"export * from './src/lib/exerciseHistoryService';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'history-query-fixture',setup(b){b.onResolve({filter:/\/supabase$/},()=>({path:'supabase',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"export const supabase=globalThis.__historyAudit;export const getTrainerId=()=> 'trainer-fixture';",loader:'js'}));}}]});
const file=resolve(out,'history-service.mjs');writeFileSync(file,bundle.outputFiles[0].text);const service=await import(pathToFileURL(file).href+'?t='+Date.now());
try{
 const latest=await service.loadLatestExercisePerformance({clientId:'client-a',exerciseId:'exercise-A',excludeWorkoutId:'current'});
 check(latest?.lastWeight===88&&latest.variations[0]==='medium','Empty latest completed workout does not hide older actual parameters');
 const filters=queries[0].filters;
 for(const expected of [['eq','client_id','client-a'],['eq','trainer_id','trainer-fixture'],['eq','status','completed'],['eq','workout_exercises.exercise_id','exercise-A'],['neq','id','current']])check(filters.some(f=>JSON.stringify(f)===JSON.stringify(expected)),`Actual query scopes ${expected[1]}`);
 queries.length=0;dataset=[workout('multi',[row('a','A',0,[set('a',1,111,'wide')]),row('b','B',1,[set('b',1,77,'medium')])])];
 const batch=await service.loadLatestExercisePerformances({clientId:'client-a',targets:[{id:'A'},{id:'B'},{id:'A'},{id:'C'}]});
 check(queries.length===1,'One client-scoped page serves all distinct exercise cards');
 check(batch.A.lastWeight===111&&batch.A.variations[0]==='wide'&&batch.B.lastWeight===77&&batch.B.variations[0]==='medium'&&batch.C===undefined,'Batched histories retain exact exercise identity and empty-state separation');
 queries.length=0;dataset=[...Array.from({length:25},(_,i)=>({...empty,id:'empty-'+i})),older];
 check((await service.loadLatestExercisePerformance({clientId:'client-a',exerciseId:'exercise-A'}))?.lastWeight===88&&queries.length===2,'Search crosses empty pages without skipping the lookahead row');
 dataset=[];check(await service.loadLatestExercisePerformance({clientId:'client-a',exerciseId:'exercise-A'})===undefined,'No completed performance returns an empty state');
 reject=true;await assert.rejects(()=>service.loadLatestExercisePerformance({clientId:'client-a',exerciseId:'exercise-A'}));check(true,'Network error stays an error instead of becoming empty history');reject=false;
 dataset=Array.from({length:1001},(_,i)=>({...empty,id:'empty-'+i}));queries.length=0;
 await assert.rejects(()=>service.loadLatestExercisePerformance({clientId:'client-a',exerciseId:'exercise-A'}),/search limit/);check(queries.length===50,'Bounded search reports a limit instead of falsely claiming no history');
}finally{delete globalThis.__historyAudit;writeFileSync(resolve(out,'history-fixed.json'),JSON.stringify({results},null,2));}
console.log(JSON.stringify(results,null,2));
