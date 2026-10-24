import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {serverTimeAt,trialRemainingDays} from '../src/lib/trialModel.ts';
import {setEntitlementSnapshot,serverHasPro,getEntitlementReceivedAt} from '../src/lib/entitlementState.ts';
import {loadWorkoutRecovery,saveWorkoutRecovery,workoutRecoveryKey} from '../src/lib/workoutRecovery.ts';
const snapshot={trainer_id:'trainer-A',plan:'pro',source:'trial',server_now:'2026-10-10T12:00:00Z',trial_started_at:'2026-09-28T12:00:00Z',trial_ends_at:'2026-10-12T12:00:00Z',remaining_days:2,preferred_accent_theme:'olive',effective_accent_theme:'olive',free_access_fixed_at:null};
const originalNow=Date.now;
try{
 for(const wrongClock of [0,Date.parse('2099-01-01T00:00:00Z')]){
  Date.now=()=>wrongClock;
  assert.equal(serverTimeAt(snapshot,100,1100),Date.parse(snapshot.server_now)+1000);
  assert.equal(trialRemainingDays(snapshot,100,100),2);
  assert.equal(trialRemainingDays(snapshot,100,100+86400000),1);
  assert.equal(trialRemainingDays(snapshot,100,100+2*86400000),0);
 }
 setEntitlementSnapshot(snapshot);assert.equal(serverHasPro('trainer-A'),true);assert.equal(serverHasPro('trainer-B'),false);
 assert.ok(getEntitlementReceivedAt()>=0);
 setEntitlementSnapshot({...snapshot,trial_ends_at:snapshot.server_now});assert.equal(serverHasPro('trainer-A'),false);
 setEntitlementSnapshot({...snapshot,source:'beta',trial_ends_at:null});assert.equal(serverHasPro('trainer-A'),true);
 setEntitlementSnapshot(null);assert.equal(serverHasPro('trainer-A'),false);
}finally{Date.now=originalNow;}
const data=new Map();globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
const draft={clientId:'locked-client',name:'Группа',status:'draft',scheduledDate:null,scheduledTime:null,exercises:[{id:'set-1',reps:12}],dirty:true};
assert.equal(saveWorkoutRecovery('trainer-A','workout-A',draft),true);
assert.deepEqual(loadWorkoutRecovery('trainer-A','workout-A'),draft);
assert.equal(loadWorkoutRecovery('trainer-B','workout-A'),null);
assert.equal(loadWorkoutRecovery('trainer-A','workout-B'),null);
saveWorkoutRecovery('trainer-A','workout-A',{...draft,dirty:false});assert.equal(loadWorkoutRecovery('trainer-A','workout-A'),null);
data.set(workoutRecoveryKey('trainer-A','workout-A'),'invalid JSON');assert.equal(loadWorkoutRecovery('trainer-A','workout-A'),null);
localStorage.setItem=()=>{throw new Error('quota');};assert.equal(saveWorkoutRecovery('trainer-A','workout-A',draft),false);
const read=p=>readFileSync(p,'utf8');
assert.match(read('src/components/TrialNotice.tsx'),/blocked \|\| busy/);
assert.match(read('src/components/TrialNotice.tsx'),/document.visibilityState !== 'visible'/);
assert.match(read('src/lib/trialActivity.ts'),/blockers.size > 0/);
assert.match(read('src/components/ProgressionView.tsx'),/enabled: startQuery.isSuccess/);
assert.match(read('src/components/ProgressionView.tsx'),/beginWorkouts\(\[workoutId,\s*candidate.id\]\)/);
assert.match(read('src/components/ClientsScreen.tsx'),/access_locked/);
console.log('Trial UI model checks passed: incorrect device clocks, expiry, identity isolation, draft retention/quota and safe notification gates.');
