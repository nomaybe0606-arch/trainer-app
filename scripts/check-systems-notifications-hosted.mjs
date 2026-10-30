import {writeFileSync} from 'node:fs';
const save=(name,value)=>writeFileSync('output/systems-audit-20261030/'+name,JSON.stringify(value,null,2));
import assert from 'node:assert/strict';import {randomBytes} from 'node:crypto';
import {JSDOM} from '../output/pro-trial-runtime/node_modules/jsdom/lib/api.js';import React,{act} from '../output/pro-trial-runtime/node_modules/react/index.js';import {createRoot} from '../output/pro-trial-runtime/node_modules/react-dom/client.js';
import {identityGate,apiKeys,createFixture,signin,request,must,assertOwn,sql,quote,TARGET} from './lib/hostedM41Test.mjs';
const dom=new JSDOM('<div id="root"></div>',{url:'http://trial-component.local',pretendToBeVisual:true});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
identityGate();if(sql('SELECT max(version) AS version FROM supabase_migrations.schema_migrations')[0].version!=='20261030090000')throw Error('Expected isolated Test M43');const keys=apiKeys(),tag='dom'+randomBytes(5).toString('hex'),u=await createFixture(keys,tag,'notices'),session=await signin(keys,u),claims=[],checks=[];
globalThis.__cfTrialTrainer=u.id;globalThis.__cfTrialSupabase={rpc:async(name)=>{const r=await request(keys,'/rest/v1/rpc/'+name,{method:'POST',token:session.access_token,body:{}});claims.push({name,stage:r.data,status:r.status});return {data:r.ok?r.data:null,error:r.ok?null:r.data};}};
const {TrialNotice,useTrialActivity,setEntitlementSnapshot,saveWorkoutRecovery,loadWorkoutRecovery}=await import('../output/pro-trial-react-test-bundle.mjs');
const root=createRoot(document.getElementById('root')),pause=ms=>new Promise(r=>setTimeout(r,ms));
function Harness({busy,blocked}){useTrialActivity(busy);return React.createElement(TrialNotice,{trainerId:u.id,blocked});}
const render=async props=>{await act(async()=>root.render(React.createElement(Harness,props)));};
const settle=async(ms=1600)=>{await act(async()=>{await pause(ms);});};
const check=(value,label)=>{assert.ok(value,label);checks.push({label,status:'PASS'});};
async function phase(delta){assertOwn(u,tag);sql(`UPDATE public.trainer_entitlements SET trial_started_at=clock_timestamp()-interval '15 days',trial_ends_at=clock_timestamp()+interval '${delta}' WHERE trainer_id=${quote(u.id)}::uuid`);setEntitlementSnapshot(must(await request(keys,'/rest/v1/rpc/get_my_entitlement',{method:'POST',token:session.access_token,body:{}}),'DOM entitlement'));}
try{
 await phase('3 days');await render({busy:true,blocked:false});await settle();check(claims.length===0&&!document.querySelector('[role=status]'),'Active workout prevents both claim and rendering');
 await render({busy:false,blocked:true});await settle();check(claims.length===0&&!document.querySelector('[role=status]'),'Unsaved form prevents both claim and rendering');
 await render({busy:false,blocked:false});await settle(2100);check(document.querySelector('[role=status]')?.textContent.includes('скоро завершится'),'Three-day warning visibly rendered in actual React component');check(claims.filter(c=>c.stage==='three_days').length===1,'Three-day claim exactly once');
 await act(async()=>document.querySelector('button').click());check(!document.querySelector('[role=status]'),'Notification can be dismissed');
 await phase('1 day');await render({busy:true,blocked:true});await settle();check(claims.filter(c=>c.stage==='one_day').length===0,'One-day stage waits for safe state');
 await render({busy:false,blocked:false});await settle(2100);check(document.querySelector('[role=status]')?.textContent.includes('первые 3 клиента'),'One-day warning describes feature/client limits');check(claims.filter(c=>c.stage==='one_day').length===1,'One-day claim exactly once');
 await act(async()=>document.querySelector('button').click());await phase('-1 second');await render({busy:true,blocked:false});await settle();check(claims.filter(c=>c.stage==='ended').length===0,'Trial ending does not interrupt active workout');
 await render({busy:false,blocked:false});await settle(2100);check(document.querySelector('[role=status]')?.textContent.includes('Все данные сохранены'),'Ended notice rendered after safe state');check(claims.filter(c=>c.stage==='ended').length===1,'Ended claim exactly once');
 await act(async()=>document.querySelector('button').click());await render({busy:false,blocked:true});await render({busy:false,blocked:false});await settle(2100);check(!document.querySelector('[role=status]'),'Already claimed ended notice is not rendered again');
 const draft={clientId:'fixture-client',name:'Несохранённая тренировка',status:'draft',scheduledDate:null,scheduledTime:null,exercises:[{id:'fixture-set',reps:17}],dirty:true};
 check(saveWorkoutRecovery(u.id,'fixture-workout',draft),'Dirty draft stored');check(loadWorkoutRecovery(u.id,'fixture-workout')?.exercises[0].reps===17,'Notification transitions retain unsaved draft');
 console.log('Actual React notification + real PostgREST claims passed:',checks.length);
 save('react-notifications.json',{target:TARGET,tag,checks,claims,browser_visual_checked:false});
}finally{await act(async()=>root.unmount());assertOwn(u,tag);must(await request(keys,'/auth/v1/admin/users/'+u.id,{admin:true,method:'DELETE'}),'Clean own DOM fixture');dom.window.close();}
