import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {mkdirSync,writeFileSync,readFileSync,readdirSync,existsSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import pg from 'pg';
const out=resolve('output/stage11b/backend'),data=resolve(out,'pg-'+randomUUID());
mkdirSync(out,{recursive:true});assert(data.startsWith(out+sep)&&!existsSync(data));
const bin=resolve('output/pro-trial-runtime/node_modules/@embedded-postgres/windows-x64/native/bin');
const run=(exe,args)=>new Promise((yes,no)=>{const p=spawn(exe,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});let log='';p.stdout.on('data',b=>log+=b);p.stderr.on('data',b=>log+=b);p.on('error',no);p.on('exit',code=>{p.stdout.destroy();p.stderr.destroy();yes({code,log});});});
const port=await new Promise(r=>{const s=createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const token=randomUUID();const cfg={host:'127.0.0.1',port,user:'postgres',database:'postgres',statement_timeout:20000};
assert(cfg.host==='127.0.0.1'&&port>1024);
const trainer='2e4e401d-e804-438e-ad89-40d616e3dda4',other=randomUUID(),client=randomUUID(),A=randomUUID(),B=randomUUID(),C=randomUUID();
const results=[],evidence={},migrations=[],defHashes={};let db,started=false,phase='setup',stopped=false;
const check=(label,ok,details)=>{results.push({phase,label,status:ok?'PASS':'FAIL',details});console.log(phase,ok?'PASS':'FAIL',label);if(!ok)process.exitCode=1;};
const observe=(label,ok,details)=>{results.push({phase,label,status:ok?'DEFECT_REPRODUCED':'NOT_REPRODUCED',details});console.log(phase,ok?'DEFECT_REPRODUCED':'NOT_REPRODUCED',label);if(!ok)process.exitCode=1;};
const q=async(sql,args=[],conn=db)=>(await conn.query(sql,args)).rows;
const v=async(sql,args=[],conn=db)=>Object.values((await q(sql,args,conn))[0])[0];
const admin=async(conn=db)=>{await conn.query("RESET ROLE;SELECT set_config('request.jwt.claim.sub','',false)");};
const auth=async(uid=trainer,conn=db)=>{await conn.query('RESET ROLE');await conn.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[uid]);await conn.query('SET ROLE authenticated');};
const opSql='SELECT public.mutate_workout_atomic($1,$2,$3,$4,$5::jsonb) AS receipt';
const input=(w,cmd,payload,oid=randomUUID())=>[w?.id??null,w?.edit_revision??null,oid,cmd,JSON.stringify({measurement_version:1,...payload})];
const mut=async(w,cmd,payload,oid=randomUUID(),conn=db)=>v(opSql,input(w,cmd,payload,oid),conn);
const snap=async(wid,conn=db)=>v('SELECT public.get_workout_edit_snapshot($1)',[wid],conn);
const denied=async(fn)=>{try{await fn();return {code:null,message:'unexpected success'}}catch(e){return {code:e.code,message:e.message}}};
const fmt=s=>s.workout_exercises.map(x=>({id:x.id,exercise:x.exercise_id,order:x.order_index,notes:x.notes,sets:x.workout_exercise_sets.map(y=>({id:y.id,number:y.set_number,weight:y.weight,reps:y.reps,rpe:y.rpe,completed:y.completed,duration:y.duration_seconds}))}));
const entries=(e=A)=>[{exercise_id:e,sets:3,reps:10,rpe:7,rest_seconds:90,weight:55,weight_unit:'kg',measurement_type:'reps',initial_sets:[{weight:55,reps:10,rpe:7},{weight:60,reps:8,rpe:8},{weight:65,reps:6,rpe:9}]}];
const create=async(name,es=entries())=>(await mut(null,'plan',{client_id:client,name,scheduled_date:null,scheduled_time:null,entries:es})).snapshot;
const ss=(w,change=(s)=>s,notes=(x)=>x.notes??'',finish=false)=>({sets:w.workout_exercises.flatMap(x=>x.workout_exercise_sets.map(y=>change({...y},x))),notes:w.workout_exercises.map(x=>({id:x.id,notes:notes(x)})),finish});
const replace=(w,row,destination,remaining,order=w.workout_exercises.map(x=>x.id))=>({exercise_id:row.id,replacement_id:destination,expected_exercise_id:row.exercise_id,remaining_only:remaining,order,set_ids:row.workout_exercise_sets.map(x=>x.id),completed_ids:row.workout_exercise_sets.filter(x=>x.completed).map(x=>x.id)});
const blankUnfinished=(s)=>s.completed?s:{...s,weight:null,reps:0,rpe:null,variation_value:null,duration_seconds:null};
let versioned=false;
const sig=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const vi=(w,c,p,oid=randomUUID())=>[w?.id??null,w?.edit_revision??null,oid,c,JSON.stringify({measurement_version:1,...(versioned?{save_integrity_version:'1'}:{}),...p})];
const vm=async(w,c,p,oid=randomUUID(),conn=db)=>v(opSql,vi(w,c,p,oid),conn);
const make=async(name,es=entries())=>(await vm(null,'plan',{client_id:client,name,scheduled_date:null,scheduled_time:null,entries:es})).snapshot;
const setValues=(row,weight=null,reps=0,duration=null,rpe=null,varValue=null)=>row.workout_exercise_sets.filter(s=>!s.completed).map(s=>({id:s.id,weight,reps,duration_seconds:duration,rpe,variation_value:varValue}));
const rp=(w,row,destination,remaining,values=setValues(row))=>({...replace(w,row,destination,remaining),replacement_values:values});
const exp=(w,row,setId)=>({exercise_id:row.id,...(setId?{set_id:setId}:{}),expected_set_ids:row.workout_exercise_sets.map(s=>s.id),expected_completed_ids:row.workout_exercise_sets.filter(s=>s.completed).map(s=>s.id),confirm_history:true});
const logical=(w,row)=>w.workout_exercises.filter(x=>x.id===row.id||(row.group_slot_id&&x.group_slot_id===row.group_slot_id));
const expEx=(w,row)=>{const rows=logical(w,row),sets=rows.flatMap(x=>x.workout_exercise_sets);return {exercise_id:row.id,exercise_ids:rows.map(x=>x.id),expected_set_ids:sets.map(s=>s.id),expected_completed_ids:sets.filter(s=>s.completed).map(s=>s.id),confirm_history:true};};
const cnt=async(ids)=>{await admin();try{return Number(await v('SELECT count(*) FROM coachflow_private.workout_write_operations WHERE trainer_id=$1 AND operation_id=ANY($2::uuid[])',[trainer,ids]));}finally{await auth(trainer);}};
const checkReject=async(label,w,c,p,code='23514')=>{const before=await snap(w.id),h=sig(before),oid=randomUUID();const er=await denied(()=>vm(w,c,p,oid));const after=await snap(w.id),ah=sig(after),receiptCount=await cnt([oid]);check(label,er.code===code&&h===ah&&receiptCount===0,{error:er,before:h,after:ah,receiptCount});return after;};
let legacyW,legacyRequest,legacyReceipt;
const beforeCandidate=async()=>{
 phase='before-candidate';versioned=false;
 check('old server has no integrity capability, so new client probe fails closed',(await denied(()=>v('SELECT public.workout_save_integrity_contract()'))).code==='42883');
 legacyW=await make('legacy pre51');
 legacyRequest=vi(legacyW,'patch_note',{exercise_id:legacyW.workout_exercises[0].id,notes:'committed old-protocol note'});
 legacyReceipt=await v(opSql,legacyRequest);legacyW=legacyReceipt.snapshot;
 check('legacy committed operation exists to test lost response across migration',await cnt([legacyRequest[2]])===1);
};
const runCandidate=async()=>{
 versioned=true;phase='candidate-M51';
 check('authenticated integrity capability returns 1',Number(await v('SELECT public.workout_save_integrity_contract()'))===1);
 check('migration did not touch existing workouts or sets',sig(await snap(legacyW.id))===sig(legacyW));
 const replay=await v(opSql,legacyRequest);
 check('exact old recorded nonce replays across capability change',replay.replayed===true&&sig(replay.snapshot)===sig(legacyW));
 const changed=[...legacyRequest];changed[4]=JSON.stringify({...JSON.parse(changed[4]),notes:'different'});
 check('different content with old nonce refused PT409',(await denied(()=>v(opSql,changed))).code==='PT409');
 const oldBlank=ss(legacyW,blankUnfinished);versioned=false;
 await checkReject('legacy new blank snapshot refused PT426 before any write',legacyW,'snapshot',oldBlank,'PT426');
 await checkReject('legacy new replacement refused PT426 before any write',legacyW,'replace',replace(legacyW,legacyW.workout_exercises[0],B,false),'PT426');
 await checkReject('legacy new append refused PT426 before any write',legacyW,'append_exercise',{exercise_id:B,sets:1,reps:5,rest:90},'PT426');
 check('legacy new plan creation refused PT426',(await denied(()=>make('must not create'))).code==='PT426');
 versioned=true;
 let w=await make('replace A-B-C-A');
 let row=w.workout_exercises[0],ids=row.workout_exercise_sets.map(s=>s.id),rowId=row.id;
 await checkReject('new replace missing replacement_values rejected',w,'replace',replace(w,row,B,false));
 await checkReject('remaining-only with zero completed rejected',w,'replace',rp(w,row,B,true));
 await checkReject('unavailable target rejected before source changes',w,'replace',rp(w,row,randomUUID(),false));
 await checkReject('replacement values missing exact ID rejected PT409',w,'replace',rp(w,row,B,false,setValues(row).slice(1)),'PT409');
 await checkReject('replacement values duplicate ID rejected PT409',w,'replace',rp(w,row,B,false,[...setValues(row).slice(1),setValues(row)[1]]),'PT409');
 await checkReject('replacement values with foreign ID rejected PT409',w,'replace',rp(w,row,B,false,[...setValues(row).slice(1),{...setValues(row)[0],id:randomUUID()}]),'PT409');
 await checkReject('replacement values attempting completed assignment refused',w,'replace',rp(w,row,B,false,setValues(row).map(x=>({...x,completed:true}))));
 await checkReject('replacement values missing required field refused',w,'replace',rp(w,row,B,false,setValues(row).map(({duration_seconds,...x})=>x)));
 await checkReject('replacement fractional repetitions refused',w,'replace',rp(w,row,B,false,setValues(row,55,2.5)));
 await checkReject('replacement mismatched reps/duration refused',w,'replace',rp(w,row,B,false,setValues(row,55,2,10)));
 let request=vi(w,'replace',rp(w,row,B,false,setValues(row,44,9,null,7,'wide')));
 let r=await v(opSql,request);w=r.snapshot;row=w.workout_exercises[0];
 check('single replace updates destination values, stable row/set identities and one receipt',w.workout_exercises.length===1&&row.id===rowId&&row.exercise_id===B&&row.workout_exercise_sets.map(s=>s.id).join()===ids.join()&&row.workout_exercise_sets.every(s=>s.weight===44&&s.reps===9&&s.rpe===7&&s.variation_value==='wide'&&!s.completed)&&await cnt([request[2]])===1);
 const repeat=await v(opSql,request);
 check('lost response identical operation replay nonduplicating',repeat.replayed===true&&sig(repeat.snapshot)===sig(w)&&await cnt([request[2]])===1);
 const stale=w;
 w=(await vm(w,'replace',rp(w,w.workout_exercises[0],C,false,setValues(w.workout_exercises[0],22,5,null,5,'medium')))).snapshot;
 check('B to C exact identity, values initialized',w.workout_exercises.length===1&&w.workout_exercises[0].exercise_id===C&&w.workout_exercises[0].workout_exercise_sets.every(s=>s.weight===22));
 const late=await v(opSql,request);
 check('older replay returns current C graph, not old B',late.replayed&&late.snapshot.workout_exercises[0].exercise_id===C&&late.applied_revision!==late.snapshot.edit_revision);
 await checkReject('stale device cannot change latest graph',stale,'replace',rp(stale,stale.workout_exercises[0],A,false),'PT409');
 w=(await vm(w,'replace',rp(w,w.workout_exercises[0],A,false,setValues(w.workout_exercises[0],55,10,null,7,'narrow')))).snapshot;
 check('A-B-C-A retains original row and set UUIDs and restored values',w.workout_exercises[0].id===rowId&&w.workout_exercises[0].exercise_id===A&&w.workout_exercises[0].workout_exercise_sets.map(s=>s.id).join()===ids.join()&&w.workout_exercises[0].workout_exercise_sets.every(s=>s.weight===55));
 // Completed history partial split, same status/date + source actual and note.
 w=await make('completed partial');
 w=(await vm(w,'snapshot',ss(w,s=>s.set_number===1?{...s,weight:77,reps:11,completed:true}:s,()=> 'source note',true))).snapshot;
 row=w.workout_exercises[0];const doneBefore=fmt(w)[0].sets[0],date=w.completed_at;
 await checkReject('full relabel completed performed source refused',w,'replace',rp(w,row,B,false));
 await checkReject('replacement values attempting target performed set UUID refused',w,'replace',rp(w,row,B,true,[...setValues(row),{id:row.workout_exercise_sets[0].id,weight:88,reps:12,duration_seconds:null,rpe:7,variation_value:null}]),'PT409');
 r=await vm(w,'replace',rp(w,row,B,true,setValues(row,40,8,null,6,'narrow')));w=r.snapshot;
 check('single atomic partial split keeps actual source result/note, completed status/date, moves remaining IDs and values',w.status==='completed'&&w.completed_at===date&&w.workout_exercises.length===2&&JSON.stringify(fmt(w)[0].sets[0])===JSON.stringify(doneBefore)&&w.workout_exercises[0].notes==='source note'&&w.workout_exercises[1].notes===''&&w.workout_exercises[1].workout_exercise_sets.map(s=>s.id).join()===row.workout_exercise_sets.slice(1).map(s=>s.id).join()&&w.workout_exercises[1].workout_exercise_sets.every(s=>s.weight===40&&s.reps===8&&!s.completed));
 // B performed first, return to A for remaining; no duplicate historical facts/set IDs.
 w=(await vm(w,'snapshot',ss(w,(s,x)=>x.exercise_id===B&&s.set_number===1?{...s,completed:true}:s,x=>x.exercise_id===B?'B note':x.notes??''))).snapshot;
 row=w.workout_exercises[1];w=(await vm(w,'replace',rp(w,row,A,true,setValues(row,65,6,null,8)))).snapshot;
 check('A-B-A partial history retains both actual facts, 3 unique set UUIDs',w.workout_exercises.map(x=>x.exercise_id).join()===[A,B,A].join()&&new Set(w.workout_exercises.flatMap(x=>x.workout_exercise_sets.map(s=>s.id))).size===3&&w.workout_exercises[0].workout_exercise_sets[0].weight===77&&w.workout_exercises[1].workout_exercise_sets[0].weight===40);
 // Noncontiguous completion is deliberately not split (stable set numbers).
 w=await make('completion gap');
 w=(await vm(w,'snapshot',ss(w,s=>({...s,completed:s.set_number===2})))).snapshot;
 await checkReject('remaining replacement on noncontiguous completed prefix refused',w,'replace',rp(w,w.workout_exercises[0],B,true));
 w=await make('all completed');
 w=(await vm(w,'snapshot',ss(w,s=>({...s,completed:true}),()=> 'history note',true))).snapshot;
 row=w.workout_exercises[0];const completeDate=w.completed_at;
 await checkReject('all-completed remaining replacement refused',w,'replace',rp(w,row,B,true));
 await checkReject('all-completed plan rewrite rejected without status/data loss',w,'plan',{client_id:client,name:'demote',entries:[],scheduled_date:null,scheduled_time:null});
 await checkReject('generic delete performed set rejected',w,'delete_set',{exercise_id:row.id,set_id:row.workout_exercise_sets[0].id});
 await checkReject('generic delete performed row rejected',w,'delete_exercise',{exercise_id:row.id,exercise_ids:[row.id]});
 await checkReject('explicit history deletion missing confirmation rejected',w,'delete_history_set',{...exp(w,row,row.workout_exercise_sets[0].id),confirm_history:false});
 await checkReject('explicit set deletion stale membership rejected',w,'delete_history_set',{...exp(w,row,row.workout_exercise_sets[0].id),expected_set_ids:row.workout_exercise_sets.slice(1).map(s=>s.id)},'PT409');
 await checkReject('explicit set deletion stale performed membership rejected',w,'delete_history_set',{...exp(w,row,row.workout_exercise_sets[0].id),expected_completed_ids:[]},'PT409');
 let delReq=vi(w,'delete_history_set',exp(w,row,row.workout_exercise_sets[0].id));
 r=await v(opSql,delReq);w=r.snapshot;
 check('explicit history set deletion removes exactly confirmed one, preserves remaining performed facts and completed status/date, one receipt',w.status==='completed'&&w.completed_at===completeDate&&w.workout_exercises[0].workout_exercise_sets.map(s=>s.id).join()===row.workout_exercise_sets.slice(1).map(s=>s.id).join()&&r.result.deleted_completed_set_ids.join()===row.workout_exercise_sets[0].id&&await cnt([delReq[2]])===1);
 const replayDelete=await v(opSql,delReq);
 check('retry confirmed historical set deletion idempotent',replayDelete.replayed&&sig(replayDelete.snapshot)===sig(w));
 row=w.workout_exercises[0];
 await checkReject('historical row deletion wrong exercise membership rejected',w,'delete_history_exercise',{...expEx(w,row),exercise_ids:[randomUUID()]},'PT409');
 await checkReject('historical row deletion missing expected completed IDs rejected',w,'delete_history_exercise',{...expEx(w,row),expected_completed_ids:[]},'PT409');
 delReq=vi(w,'delete_history_exercise',expEx(w,row));r=await v(opSql,delReq);w=r.snapshot;
 check('explicit history sole row deletion keeps completed status/date; actual empty history only on confirmation',w.status==='completed'&&w.completed_at===completeDate&&w.workout_exercises.length===0&&r.result.deleted_completed_set_ids.length===2&&await cnt([delReq[2]])===1);
 const replayExercise=await v(opSql,delReq);
 check('retry confirmed historical exercise deletion idempotent',replayExercise.replayed&&sig(replayExercise.snapshot)===sig(w));
 // Confirmed empty/skipped historical row safe explicitly.
 w=(await vm(w,'append_exercise',{exercise_id:B,sets:1,reps:10,rest:90})).snapshot;
 row=w.workout_exercises[0];w=(await vm(w,'delete_history_exercise',expEx(w,row))).snapshot;
 check('explicit removal of unperformed row from completed history works and preserves status',w.status==='completed'&&w.completed_at===completeDate&&w.workout_exercises.length===0);
 // Non-destructive generic deletion of appended unperformed from completed history.
 w=(await vm(w,'append_exercise',{exercise_id:C,sets:1,reps:10,rest:90})).snapshot;
 row=w.workout_exercises[0];w=(await vm(w,'delete_exercise',{exercise_id:row.id,exercise_ids:[row.id]})).snapshot;
 check('generic deletion of unperformed row preserves completed history status',w.status==='completed'&&w.completed_at===completeDate&&w.workout_exercises.length===0);
 // Planned edits cannot bypass performed protection on active/scheduled workouts.
 w=await make('active plan protection');
 w=(await vm(w,'snapshot',ss(w,s=>({...s,completed:s.set_number===1})))).snapshot;
 row=w.workout_exercises[0];
 await checkReject('plan cannot omit performed exercise from active workout',w,'plan',{client_id:client,name:'omit',entries:[],scheduled_date:null,scheduled_time:null});
 await checkReject('plan cannot relabel performed exercise row',w,'plan',{client_id:client,name:'relabel',entries:[{...entries(B)[0],workout_exercise_id:row.id}],scheduled_date:null,scheduled_time:null});
 await checkReject('plan cannot truncate performed set',w,'plan',{client_id:client,name:'truncate',entries:[{...entries(A)[0],workout_exercise_id:row.id,sets:0,initial_sets:[]}],scheduled_date:null,scheduled_time:null});
 const performed=fmt(w)[0].sets[0];
 w=(await vm(w,'plan',{client_id:client,name:'legitimate planned update',scheduled_date:null,scheduled_time:null,entries:[{...entries(A)[0],workout_exercise_id:row.id,initial_sets:[{weight:99,reps:99,rpe:9},{weight:80,reps:8,rpe:7},{weight:90,reps:6,rpe:8}]}]})).snapshot;
 check('valid active plan saves uncompleted per-set weights without rewriting performed values (M48)',JSON.stringify(fmt(w)[0].sets[0])===JSON.stringify(performed)&&w.workout_exercises[0].workout_exercise_sets[1].weight===80);
 // Time/lb measurement replacement reuses same unit/type and explicit duration.
 w=await make('time and lb',[{exercise_id:A,sets:2,reps:0,rpe:6,rest_seconds:30,weight:null,weight_unit:'lb',measurement_type:'time',duration_seconds:15,initial_sets:[{weight:null,reps:0,duration_seconds:15,rpe:6},{weight:5,reps:0,duration_seconds:20,rpe:7}]}]);
 row=w.workout_exercises[0];await checkReject('time exercise replacement rejects repetitions',w,'replace',rp(w,row,B,false,setValues(row,10,5,20,7)));
 w=(await vm(w,'replace',rp(w,row,B,false,setValues(row,null,0,45,7)))).snapshot;
 check('time/lb replacement preserves measurement and exact seconds with absent weight',w.workout_exercises[0].measurement_type==='time'&&w.workout_exercises[0].weight_unit==='lb'&&w.workout_exercises[0].workout_exercise_sets.every(s=>s.duration_seconds===45&&s.weight===null&&s.reps===0));
 // Group slots, continuation offsets and whole logical deletion.
 const gid=randomUUID(),s1=randomUUID(),s2=randomUUID(),s3=randomUUID();
 const groupEntry=(e,slot,order)=>({...entries(e)[0],group_id:gid,group_slot_id:slot,group_order:order,group_rest_between_exercises_seconds:0,group_rest_between_rounds_seconds:90});
 w=await make('grouped logical deletion',[groupEntry(A,s1,0),groupEntry(C,s2,1),groupEntry(A,s3,2)]);
 w=(await vm(w,'snapshot',ss(w,(s,x)=>({...s,completed:x.group_slot_id===s1&&s.set_number===1})))).snapshot;
 row=w.workout_exercises[0];w=(await vm(w,'replace',rp(w,row,B,true,setValues(row,12,4)))).snapshot;
 check('grouped partial split preserves slot and round continuation',w.workout_exercises[0].group_slot_id===w.workout_exercises[1].group_slot_id&&w.workout_exercises[1].continuation_index===1&&w.workout_exercises[1].round_offset===1);
 row=w.workout_exercises[0];await checkReject('generic grouped delete performed source denied',w,'delete_exercise',{exercise_id:row.id,exercise_ids:logical(w,row).map(x=>x.id)});
 await checkReject('historical grouped delete rejects missing continuation segment',w,'delete_history_exercise',{...expEx(w,row),exercise_ids:[row.id]},'PT409');
 // Explicit delete performed source set only; continuation offset recalculated and identity retained.
 w=(await vm(w,'delete_history_set',exp(w,row,row.workout_exercise_sets[0].id))).snapshot;
 check('grouped explicit performed set deletion recalculates offset before receipt',w.workout_exercises[0].workout_exercise_sets.length===0&&w.workout_exercises[1].round_offset===0&&sig(await snap(w.id))===sig(w));
 // Mark continuation performed, then remove whole logical block under confirmation.
 w=(await vm(w,'snapshot',ss(w,(s,x)=>({...s,completed:x.group_slot_id===s1&&x.continuation_index===1&&s.set_number===1})))).snapshot;
 row=w.workout_exercises[1];const otherRows=w.workout_exercises.slice(2).map(x=>x.id),groupDel=await vm(w,'delete_history_exercise',expEx(w,row));w=groupDel.snapshot;
 check('grouped historical logical deletion removes both segments, preserves other row IDs, compacts group positions and returned snapshot',w.workout_exercises.map(x=>x.id).join()===otherRows.join()&&w.workout_exercises.map(x=>x.order_index).join()==='0,1'&&w.workout_exercises.map(x=>x.group_slot.position).join()==='0,1'&&groupDel.result.deleted_exercise_ids.length===2&&sig(await snap(w.id))===sig(w));
 row=w.workout_exercises[0];w=(await vm(w,'delete_exercise',{exercise_id:row.id,exercise_ids:[row.id]})).snapshot;
 check('grouped generic delete dissolves singleton before returned confirmation',w.workout_exercises.length===1&&w.workout_exercises[0].group_slot.group_id===null&&w.workout_exercises[0].order_index===0&&sig(await snap(w.id))===sig(w));
 // Late failures after actual mutation and value transfer, one receipt boundary.
 await admin();
 await db.query("CREATE FUNCTION coachflow_private.stage11b_fail_receipt() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN IF NEW.operation_id::text=current_setting('stage11b.fail_operation',true) THEN RAISE EXCEPTION 'synthetic late receipt write failure' USING ERRCODE='P0001'; END IF; RETURN NEW; END $$;CREATE TRIGGER stage11b_fail_receipt BEFORE INSERT ON coachflow_private.workout_write_operations FOR EACH ROW EXECUTE FUNCTION coachflow_private.stage11b_fail_receipt()");
 await auth(trainer);
 w=await make('late failure replacement');
 w=(await vm(w,'snapshot',ss(w,s=>({...s,completed:s.set_number===1}),()=> 'retain source note',true))).snapshot;
 row=w.workout_exercises[0];let beforeHash=sig(w),oid=randomUUID();
 await db.query("SELECT set_config('stage11b.fail_operation',$1,false)",[oid]);
 const injected=await denied(()=>vm(w,'replace',rp(w,row,B,true,setValues(row,45,9,null,6)),oid));
 await db.query("SELECT set_config('stage11b.fail_operation','',false)");
 check('late replacement receipt fault after real split and values rolls back exact source/status/revision and inserts zero receipts',injected.code==='P0001'&&injected.message==='synthetic late receipt write failure'&&beforeHash===sig(await snap(w.id))&&await cnt([oid])===0,{error:injected,before:beforeHash,after:sig(await snap(w.id)),receiptCount:await cnt([oid])});
 // Exact idempotent concurrent independent native sessions.
 w=await make('concurrent replace');row=w.workout_exercises[0];
 const a=new pg.Client(cfg),b=new pg.Client(cfg);await a.connect();await b.connect();
 try{
  for(const z of [a,b]){assert.equal(await v('SELECT token::text FROM public.coachflow_local_test_marker',[],z),token);await auth(trainer,z)}
  const same=vi(w,'replace',rp(w,row,B,false,setValues(row,33,7)));
  await a.query('BEGIN');const one=await v(opSql,same,a);const pending=v(opSql,same,b);
  await new Promise(z=>setTimeout(z,70));await a.query('COMMIT');const two=await pending;
  check('concurrent identical atomic replacement replays one receipt and stable row with no duplicates',two.replayed===true&&sig(one.snapshot)===sig(two.snapshot)&&two.snapshot.workout_exercises.length===1&&await cnt([same[2]])===1);
  const old=two.snapshot;
  await a.query('BEGIN');const win=await vm(old,'replace',rp(old,old.workout_exercises[0],C,false,setValues(old.workout_exercises[0],10,5)),randomUUID(),a);
  const lose=denied(()=>vm(old,'replace',rp(old,old.workout_exercises[0],A,false),randomUUID(),b));
  await new Promise(z=>setTimeout(z,70));await a.query('COMMIT');const loser=await lose;
  check('concurrent different replacement stale revision returns PT409, winner unchanged',loser.code==='PT409'&&sig(await snap(w.id))===sig(win.snapshot));
 }finally{await a.query('ROLLBACK').catch(()=>{});await b.query('ROLLBACK').catch(()=>{});await a.end();await b.end();}
 // ownership, ACL, raw mutation and internal helper access unchanged
 await auth(other);
 check('nonowner cannot mutate through candidate',(await denied(()=>vm(w,'snapshot',ss(w)))).code==='42501');
 await auth(trainer);
 check('legacy replace raw RPC denied after migration',(await denied(()=>v('SELECT public.replace_remaining_workout_sets_atomic($1,$2,$3)',[randomUUID(),B,[]]))).code==='42501');
 check('raw workout table mutation denied after migration',(await denied(()=>q('UPDATE public.workouts SET name=$1 WHERE id=$2',['forbidden',w.id]))).code==='42501');
 await admin();await db.query('SET ROLE anon');
 check('unauthenticated capability denied',(await denied(()=>v('SELECT public.workout_save_integrity_contract()'))).code==='42501');
 await admin();
 check('anon cannot execute public main writer',!await v("SELECT has_function_privilege('anon','public.mutate_workout_atomic(uuid,uuid,uuid,text,jsonb)','EXECUTE')"));
 check('authenticated cannot execute private new helper',!await v("SELECT has_function_privilege('authenticated','coachflow_private.delete_workout_exercise_confirmed(uuid,text,jsonb,boolean)','EXECUTE')"));
 await auth(trainer);
};

try{
 let r=await run(resolve(bin,'initdb.exe'),['-D',data,'-U','postgres','-A','trust','--encoding=UTF8','--locale=C']);assert.equal(r.code,0,r.log);
 r=await run(resolve(bin,'pg_ctl.exe'),['-D',data,'-l',resolve(data,'server.log'),'-o','-h 127.0.0.1 -p '+port,'-w','start']);assert.equal(r.code,0,r.log);started=true;
 db=new pg.Client(cfg);await db.connect();
 const local=await q("SELECT inet_server_addr()::text AS address,inet_server_port() AS port,current_database() AS database,version() AS version");assert.equal(local[0].address,'127.0.0.1/32');assert.equal(local[0].port,port);assert.equal(local[0].database,'postgres');
 await db.query('CREATE TABLE public.coachflow_local_test_marker(token uuid PRIMARY KEY)');await db.query('INSERT INTO public.coachflow_local_test_marker VALUES($1)',[token]);assert.equal(await v('SELECT token::text FROM public.coachflow_local_test_marker'),token);
 evidence.localConnection={...local[0],marker:'matched unique launcher token',dataDirectoryVerified:data.startsWith(out+sep)};
 await db.query("CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE SCHEMA extensions;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions");
 const names=readdirSync('supabase/migrations').filter(x=>x.endsWith('.sql')).sort(),last=names.at(-1);assert(last==='20270101180000_workout_save_integrity.sql');assert.equal(names.length,51);
 for(const name of names.slice(0,-1)){if(name.startsWith('20261010120000'))await db.query("INSERT INTO auth.users(id,email) VALUES($1,'synthetic@fixture.invalid')",[trainer]);await db.query(readFileSync('supabase/migrations/'+name,'utf8'));migrations.push(name);}
 await db.query("INSERT INTO auth.users(id,email) VALUES($1,'other@fixture.invalid')",[other]);await auth(trainer);
 await db.query("INSERT INTO public.clients(id,trainer_id,first_name,last_name) VALUES($1,$2,'Synthetic','11A')",[client,trainer]);
 for(const [id,n] of [[A,'A'],[B,'B'],[C,'C']])await db.query("INSERT INTO public.exercise_library(id,trainer_id,name,muscle_group,equipment,is_custom,variation_type) VALUES($1,$2,$3,'Грудь','Штанга',true,'grip_width')",[id,trainer,'Stage11A fixture '+n]);
 const defs=async()=>{await admin();const rows=await q("SELECT p.oid::regprocedure::text AS signature,pg_get_functiondef(p.oid) AS body,coalesce(p.proacl::text,'') AS acl,p.proowner::regrole::text AS owner,p.prosecdef AS definer FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN('mutate_workout_atomic','replace_workout_exercise_atomic','replace_remaining_workout_sets_atomic','replace_remaining_workout_sets_atomic_m37_base','replace_remaining_workout_sets_atomic_m32_base','get_workout_edit_snapshot') ORDER BY p.oid::regprocedure::text");return rows.map(({body,...x})=>({...x,sha256:createHash('sha256').update(body).digest('hex')}))};
 defHashes.before=await defs();await auth(trainer);await beforeCandidate();await admin();
 await db.query(readFileSync('supabase/migrations/'+last,'utf8'));migrations.push(last);defHashes.after=await defs();
 const changes=defHashes.after.filter((x,i)=>x.sha256!==defHashes.before[i].sha256);
 check('candidate only rewrites main writer body and retains ACL/owner/security',changes.length===1&&changes[0].signature==='mutate_workout_atomic(uuid,uuid,uuid,text,jsonb)'&&defHashes.after.every((x,i)=>x.acl===defHashes.before[i].acl&&x.owner===defHashes.before[i].owner&&x.definer===defHashes.before[i].definer));
 await auth(trainer);await runCandidate();
}catch(e){console.error(e);evidence.fatal={code:e.code,message:e.message,stack:e.stack};process.exitCode=1;}
finally{if(db)await db.end().catch(()=>{});if(started){assert(data.startsWith(out+sep)&&readFileSync(resolve(data,'PG_VERSION'),'utf8').trim()==='18');const r=await run(resolve(bin,'pg_ctl.exe'),['-D',data,'-w','-m','fast','stop']);stopped=r.code===0;if(!stopped){console.error(r.log);process.exitCode=1}}writeFileSync(resolve(out,'stage11b-database-results.json'),JSON.stringify({stopped,productionRequests:0,appliedMigrations:migrations.length,migrations,defHashes,results,evidence},null,2));console.log('RESULTS',results.length,'PASS',results.filter(x=>x.status==='PASS').length,'DEFECTS',results.filter(x=>x.status==='DEFECT_REPRODUCED').length,'FAILED',results.filter(x=>['FAIL','NOT_REPRODUCED'].includes(x.status)).length,'stopped',stopped);}
