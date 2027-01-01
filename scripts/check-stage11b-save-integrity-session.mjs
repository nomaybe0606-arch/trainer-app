import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { WorkoutEditSession, WorkoutWriteError, workoutOperationKey } from '../src/lib/workoutEditSession.ts';
import { hasRetainedWorkoutRecovery, protectedFetch, getUpdateSafety, acquireUpdateLock, releaseUpdateLock } from '../src/lib/updateSafety.ts';
import { withWorkoutRequestTimeout } from '../src/lib/workoutRequestTimeout.ts';
class Store {
  m=new Map();
  get length(){return this.m.size;}
  key(i){return [...this.m.keys()][i]??null;}
  getItem(k){return this.m.get(k)??null;}
  setItem(k,v){this.m.set(k,String(v));}
  removeItem(k){this.m.delete(k);}
}
const TRAINER='synthetic-trainer', WORKOUT='synthetic-workout', CLIENT='synthetic-client';
const detail=(rev='r1',id=WORKOUT,rows=[])=>({id,trainer_id:TRAINER,edit_revision:rev,client_id:CLIENT,status:'completed',name:'Synthetic',scheduled_date:null,scheduled_time:null,workout_exercises:rows});
const receipt=(o,revision='r2',id=WORKOUT)=>({workout_id:id,operation_id:o.operationId,applied_revision:revision,replayed:false,result:{},snapshot:detail(revision,id)});
const context=()=>{const store=new Store(),session=new WorkoutEditSession(TRAINER,WORKOUT,null,store);session.acceptServer(detail());session.retain=state=>{store.setItem('coachflowWorkoutRecovery:'+TRAINER+':'+WORKOUT+':draft:one',JSON.stringify({dirty:!!state.pending||!!state.conflict,editState:state,exercises:[]}));return true;};return{store,session};};
const results=[];
async function check(name,run){await run();results.push(name);console.log('PASS',name);}
const request={save_integrity_version:'1',value:42};
for(const status of [400,401,403,409,408,429,500,502,503,504]) await check('HTTP '+status+' classified conservatively',async()=>{
  const {session,store}=context();let operation;
  await assert.rejects(session.execute('snapshot',request,async o=>{operation=o;throw new WorkoutWriteError('synthetic',status===409?'PT409':'PGRST000',status);}));
  assert.equal(session.pending.outcome,[400,401,403,409].includes(status)?'rejected':'unknown');
  assert.equal(session.conflict,status===409);
  assert(store.getItem(workoutOperationKey(TRAINER,operation.operationId)));assert(hasRetainedWorkoutRecovery(store));
});
await check('unknown 503 with PGRST code does not permit new nonce',async()=>{const{session}=context(),nonces=[];
  await assert.rejects(session.execute('replace',request,async o=>{nonces.push(o.operationId);throw new WorkoutWriteError('ambiguous','PGRST000',503);}));
  await assert.rejects(session.execute('replace',{...request,value:99},async()=>{throw Error('must not dispatch');}),e=>e.code==='CF_PENDING');
  const r=await session.retryPending(async o=>{nonces.push(o.operationId);assert.deepEqual(o.payload,request);return {...receipt(o),replayed:true};});
  assert.equal(new Set(nonces).size,1);assert(r.replayed);assert.equal(session.pending,null);
});
await check('old pending nonce exact original legacy payload, no v1 injected',async()=>{const store=new Store(),legacy={value:25};const old=new WorkoutEditSession(TRAINER,WORKOUT,null,store);old.acceptServer(detail());await assert.rejects(old.execute('snapshot',legacy,async()=>{throw Error('offline');}));
  const session=new WorkoutEditSession(TRAINER,WORKOUT,old.serialize(),store);const prior=old.pending.operationId;
  await assert.rejects(session.execute('snapshot',{...legacy,save_integrity_version:'1'},async()=>{throw Error('must not dispatch');}),e=>e.code==='CF_PENDING');
  await session.retryPending(async o=>{assert.equal(o.operationId,prior);assert.deepEqual(o.payload,legacy);return {...receipt(o),replayed:true};});
  assert.equal(session.pending,null);
});
await check('wrong-workout/same-trainer receipt blocked',async()=>{const{session}=context();await assert.rejects(session.execute('snapshot',request,async o=>receipt(o,'r2','other-workout')),e=>e.code==='CF_PENDING');assert.equal(session.workoutId,WORKOUT);assert.equal(session.pending.outcome,'unknown');});
await check('receipt snapshot id mismatch blocked',async()=>{const{session}=context();await assert.rejects(session.execute('snapshot',request,async o=>({...receipt(o),snapshot:detail('r2','other-workout')})),e=>e.code==='CF_PENDING');});
await check('wrong trainer receipt blocked',async()=>{const{session}=context();await assert.rejects(session.execute('snapshot',request,async o=>({...receipt(o),snapshot:{...detail('r2'),trainer_id:'other'}})),e=>e.code==='CF_PENDING');});
await check('wrong operation ID blocked',async()=>{const{session}=context();await assert.rejects(session.execute('snapshot',request,async o=>({...receipt(o),operation_id:'wrong'})),e=>e.code==='CF_PENDING');});
await check('explicit reviewed schedule merge target accepted',async()=>{const{session}=context();const target='reviewed-target';await session.execute('reschedule',{...request,target_id:target},async o=>receipt(o,'r2',target));assert.equal(session.workoutId,target);});
await check('unreviewed schedule merge target rejected',async()=>{const{session}=context();await assert.rejects(session.execute('reschedule',{...request,target_id:'reviewed-target'},async o=>receipt(o,'r2','unreviewed-target')),e=>e.code==='CF_PENDING');});
await check('new plan may allocate identity only for intended client',async()=>{const store=new Store(),session=new WorkoutEditSession(TRAINER,null,null,store);await session.execute('plan',{...request,client_id:CLIENT},async o=>receipt(o,'r2'));assert.equal(session.workoutId,WORKOUT);});
await check('wrong-client new plan response blocked',async()=>{const session=new WorkoutEditSession(TRAINER,null,null,new Store());await assert.rejects(session.execute('plan',{...request,client_id:CLIENT},async o=>({...receipt(o),snapshot:{...detail('r2'),client_id:'other-client'}})),e=>e.code==='CF_PENDING');});
await check('delete receipt accepted only for matching explicit delete_workout',async()=>{const{session}=context();await assert.rejects(session.execute('snapshot',request,async o=>({workout_id:WORKOUT,operation_id:o.operationId,deleted:true,result:{},replayed:false})),e=>e.code==='CF_PENDING');const next=context().session;await next.execute('delete_workout',request,async o=>({workout_id:WORKOUT,operation_id:o.operationId,deleted:true,result:{},replayed:false}));assert.equal(next.pending,null);});
await check('acceptServer cannot silently replace existing workout',async()=>{const{session}=context();assert.throws(()=>session.acceptServer(detail('r2','other-workout')),e=>e.code==='CF_IDENTITY');});
await check('replayed operation followed by other-device revision blocks overwrite',async()=>{const{session}=context();await assert.rejects(session.execute('snapshot',request,async()=>{throw Error('lost');}));await assert.rejects(session.retryPending(async o=>({...receipt(o),replayed:true,snapshot:detail('r3')})),e=>e.code==='PT409');assert(session.conflict);assert.equal(session.revision,'r1');});
function journal(store,operation,{trainer=TRAINER,receipt=null}={}){store.setItem(workoutOperationKey(trainer,operation.operationId),JSON.stringify({version:42,trainerId:trainer,operation,...(receipt?{receipt}:{})}));}
const op=(id,workoutId=WORKOUT)=>({operationId:id,workoutId,expectedRevision:'r1',command:'replace',payload:{...request},outcome:'unknown'});
await check('journal-only cold reopen restores exact intent, blocks update, then retry confirms',async()=>{const store=new Store(),original=op('nonce-a');journal(store,original);assert(hasRetainedWorkoutRecovery(store));const s=new WorkoutEditSession(TRAINER,WORKOUT,null,store);assert(s.journalOnlyRecovery);assert.equal(s.journalRecoveryCount,1);assert.equal(s.pending.operationId,original.operationId);assert.equal(s.revision,'r1');assert.throws(()=>s.acceptServer(detail('r2')),e=>e.code==='CF_PENDING');await s.retryPending(async o=>{assert.deepEqual(o.payload,original.payload);return receipt(o);});assert(!s.journalOnlyRecovery);assert(!hasRetainedWorkoutRecovery(store));});
await check('journal-only provenance survives second cold remount and cannot be adopted silently',async()=>{const store=new Store();journal(store,op('remount-nonce'));const first=new WorkoutEditSession(TRAINER,WORKOUT,null,store);assert(first.journalOnlyRecovery);const second=new WorkoutEditSession(TRAINER,WORKOUT,first.serialize(),store);assert(second.journalOnlyRecovery);assert.equal(second.pending.operationId,'remount-nonce');assert.throws(()=>second.acceptServer(detail('r2')),e=>e.code==='CF_PENDING');await second.retryPending(async o=>receipt(o));assert(!second.journalOnlyRecovery);assert.equal(second.serialize().journalOnly,false);});
await check('M51 exact legacy nonce refusal is deterministic but requires review before new intent',async()=>{const store=new Store(),original={...op('legacy-orphan'),payload:{value:42}};journal(store,original);const session=new WorkoutEditSession(TRAINER,WORKOUT,null,store);assert(session.journalOnlyRecovery);let attempts=0;await assert.rejects(session.retryPending(async o=>{attempts++;assert.equal(o.operationId,original.operationId);assert.deepEqual(o.payload,original.payload);throw new WorkoutWriteError('update required','PT426',426);}),e=>e.code==='PT426');assert.equal(attempts,1);assert.equal(session.pending.outcome,'rejected');assert(session.conflict);assert(!session.journalOnlyRecovery);await assert.rejects(session.execute('snapshot',request,async()=>{throw Error('must not dispatch');}),e=>e.code==='PT409');});
await check('journal replay with newer authoritative revision allows explicit review, never silent overwrite',async()=>{const store=new Store();const original=op('confirmed-newer');journal(store,original);const session=new WorkoutEditSession(TRAINER,WORKOUT,null,store);await assert.rejects(session.retryPending(async o=>({...receipt(o,'r2'),replayed:true,snapshot:detail('r3')})),e=>e.code==='PT409');assert(session.conflict);assert(!session.journalOnlyRecovery);assert.equal(session.revision,'r1');assert(hasRetainedWorkoutRecovery(store));session.acceptServer(detail('r3'));assert(!session.conflict);assert.equal(session.revision,'r3');assert(!hasRetainedWorkoutRecovery(store));});
await check('multiple orphan journals remain untouched and no network call',async()=>{const store=new Store();journal(store,op('nonce-a'));journal(store,op('nonce-b'));const s=new WorkoutEditSession(TRAINER,WORKOUT,null,store);assert(s.conflict);assert.equal(s.journalRecoveryCount,2);assert.equal(s.pending,null);await assert.rejects(s.execute('snapshot',request,async()=>{throw Error('must not dispatch');}),e=>e.code==='CF_PENDING');assert.equal(store.length,2);assert(hasRetainedWorkoutRecovery(store));});
await check('other trainer/workout and orphan new plan never inferred',async()=>{const store=new Store();journal(store,op('other-workout','other'));journal(store,op('other-trainer'),{trainer:'other'});journal(store,{...op('new-plan',null),command:'plan',expectedRevision:null});const s=new WorkoutEditSession(TRAINER,WORKOUT,null,store);assert(!s.journalOnlyRecovery);assert.equal(s.pending,null);assert(hasRetainedWorkoutRecovery(store));});
await check('definitively rejected journal without receipt does not block PWA',async()=>{const store=new Store();journal(store,{...op('rejected'),outcome:'rejected'});assert(!hasRetainedWorkoutRecovery(store));});
await check('malformed journal is conservatively retained, never executed',async()=>{const store=new Store();store.setItem(workoutOperationKey(TRAINER,'malformed'),'{');assert(hasRetainedWorkoutRecovery(store));const s=new WorkoutEditSession(TRAINER,WORKOUT,null,store);assert(!s.journalOnlyRecovery);});
await check('journal with receipt retained when full local confirmation absent',async()=>{const store=new Store();const original=op('receipt-journal');journal(store,original,{receipt:receipt(original)});assert(hasRetainedWorkoutRecovery(store));const s=new WorkoutEditSession(TRAINER,WORKOUT,null,store);assert.equal(s.pending.operationId,original.operationId);});
await check('orphan identity-free plan blocks new create without choosing a nonce',async()=>{const store=new Store();journal(store,{...op('new-plan',null),command:'plan',expectedRevision:null});const s=new WorkoutEditSession(TRAINER,null,null,store);assert(s.journalOnlyRecovery);assert(s.conflict);assert.equal(s.pending,null);await assert.rejects(s.execute('plan',{...request,client_id:CLIENT},async()=>{throw Error('must not dispatch');}),e=>e.code==='CF_PENDING');assert.equal(store.length,1);});
await check('inaccessible storage blocks PWA update instead of clearing or throwing',async()=>{const inaccessible={get length(){throw new Error('storage unavailable');}};assert(hasRetainedWorkoutRecovery(inaccessible));assert(!acquireUpdateLock(()=>!hasRetainedWorkoutRecovery(inaccessible)));});
await check('protected write body and app update lock remain coupled',async()=>{const fetcher=protectedFetch(async()=>new Response('{"ok":true}',{status:200}));const r=await fetcher('https://example.invalid/synthetic',{method:'POST'});assert.equal(getUpdateSafety().operations,1);assert(!acquireUpdateLock(()=>true));await r.json();assert.equal(getUpdateSafety().operations,0);assert(acquireUpdateLock(()=>true));releaseUpdateLock();});
const bundle=await build({stdin:{contents:"export * from './src/lib/workoutConflicts';export * from './src/lib/workoutSaveConfirmation';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,format:'esm',platform:'node',write:false});
const m=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const set=(id,weight=40)=>({id,set_number:1,weight,reps:10,duration_seconds:null,rpe:null,variation_value:null,completed:true});
const ex=(id,eid,sets=[set('set-a')])=>({id,exercise_id:eid,exercise:{name:eid},notes:'',group_slot_id:null,group_slot:null,continuation_index:0,round_offset:0,rest_seconds:90,weight_unit:'kg',measurement_type:'reps',workout_exercise_sets:sets});
const base=detail('r1',WORKOUT,[ex('a','Exercise A')]),local=m.serverWorkoutSnapshot(base);
for(const [name,remote] of [
 ['server-only exercise append',detail('r2',WORKOUT,[ex('a','Exercise A'),ex('b','Exercise B',[set('set-b')])])],
 ['server-only set append',detail('r2',WORKOUT,[ex('a','Exercise A',[set('set-a'),{...set('set-b'),set_number:2}])])],
 ['canonical exercise identity changed',detail('r2',WORKOUT,[ex('a','Exercise B')])],
 ['local-only exercise',detail('r2',WORKOUT,[])],
 ['local-only set',detail('r2',WORKOUT,[ex('a','Exercise A',[])])],
 ['status change',{...base,status:'scheduled'}],
 ['group or measurement change',detail('r2',WORKOUT,[{...ex('a','Exercise A'),weight_unit:'lb'}])]
]) await check(name+' shows difference and blocks blind overwrite',async()=>{assert(!m.sameWorkoutStructure(local,remote));assert(m.workoutConflictDifferences(local,remote).length>0);});
await check('numeric conflict remains reviewable',async()=>{const remote=detail('r2',WORKOUT,[ex('a','Exercise A',[set('set-a',45)])]);assert(m.sameWorkoutStructure(local,remote));assert.equal(m.workoutConflictDifferences(local,remote).length,1);});
await check('old identity values and notes do not leak to replacement',async()=>{const modified={...local,exercises:[{...local.exercises[0],notes:'old comment',sets:[{...local.exercises[0].sets[0],weight:70}]}]};const remote=detail('r2',WORKOUT,[ex('a','Exercise B',[set('set-a',5)])]);const merged=m.mergeAcknowledgedWorkout(base,modified,remote);assert.equal(merged.exercises[0].notes,'');assert.equal(merged.exercises[0].sets[0].weight,5);});
await check('real local HTTP timeout after commit and nonce replay',async()=>{
  const ledger=new Map();let writes=0,delay=300,rev=1;const srv=createServer(async(req,r)=>{if(req.method!=='POST'||req.url!='/rpc'){r.writeHead(404).end();return;}let raw='';for await(const c of req)raw+=c;const o=JSON.parse(raw);let data=ledger.get(o.operationId);if(data)data={...data,replayed:true};else{rev++;writes++;data=receipt(o,'r'+rev);ledger.set(o.operationId,data);}setTimeout(()=>{if(!r.destroyed){r.writeHead(200,{'content-type':'application/json'});r.end(JSON.stringify(data));}},delay);});
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok));const url='http://127.0.0.1:'+srv.address().port+'/rpc';const{session}=context();
  const transport=ms=>o=>withWorkoutRequestTimeout(async signal=>{const r=await fetch(url,{method:'POST',body:JSON.stringify(o),signal});return r.json();},ms);
  try{await assert.rejects(session.execute('replace',request,transport(75)),e=>e.code==='CF_NETWORK');assert.equal(writes,1);delay=10;const r=await session.retryPending(transport(250));assert(r.replayed);assert.equal(writes,1);}finally{await new Promise(ok=>srv.close(ok));}
});
console.log(JSON.stringify({checks:results.length,passed:results.length,productionRequests:0,results},null,2));
