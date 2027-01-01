import assert from 'node:assert/strict';
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';import {pathToFileURL} from 'node:url';
const dir='output/stage11b/frontend';mkdirSync(join(dir,'shots'),{recursive:true});mkdirSync(join(dir,'video'),{recursive:true});
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||pathToFileURL(join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs')).href);
const b=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true,args:['--disable-gpu']});
const results=[];const failures=[];const pause=ms=>new Promise(r=>setTimeout(r,ms));
function seed(status='planned',completed=[true,false,false],weight=[40,60,80],note='Source note — never copy to destination'){
 const exercise={id:'A',name:'Exercise A',muscle_group:'Грудь',equipment:'Штанга',variation_type:'grip_width',is_custom:false};
 return {id:'a',client_id:'client-a',trainer_id:'fixture',name:'Synthetic 11A Workout',status,edit_revision:'1',template_id:null,scheduled_date:'2027-01-01',scheduled_time:null,updated_at:'2027-01-01T10:00:00Z',completed_at:status==='completed'?'2027-01-01T11:00:00Z':null,workout_exercises:[{id:'ex-a',workout_id:'a',exercise_id:'A',order_index:0,exercise,notes:note,rest_seconds:90,group_slot_id:null,group_slot:null,continuation_index:0,round_offset:0,weight_unit:'kg',measurement_type:'reps',prescribed_sets:completed.length,prescribed_reps:10,prescribed_rpe:null,workout_exercise_sets:completed.map((c,i)=>({id:'s'+i,workout_exercise_id:'ex-a',set_number:i+1,weight:weight[i],reps:10+i,duration_seconds:null,rpe:null,variation_value:null,completed:c}))}]};
}
async function runCase(name,initial,action,{record=false}={}){
 const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1,});
 const requests=[],pageErrors=[];
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!=='http://localhost'){requests.push(u.origin);return r.abort();}
  if(u.pathname==='/fixture.html')return r.fulfill({contentType:'text/html',body:readFileSync(join(dir,'fixture.html'),'utf8')});
  if(u.pathname==='/fixture.js')return r.fulfill({contentType:'application/javascript',body:readFileSync(join(dir,'fixture.js'),'utf8')});
  return r.fulfill({status:404,body:''});
 });
 const p=await ctx.newPage();p.setDefaultTimeout(5000);let cdp,frames=[];if(record){cdp=await ctx.newCDPSession(p);cdp.on('Page.screencastFrame',async e=>{frames.push({t:Date.now(),data:e.data});await cdp.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{});});await cdp.send('Page.startScreencast',{format:'jpeg',quality:70,maxWidth:390,maxHeight:844,everyNthFrame:2});}p.on('pageerror',e=>pageErrors.push(e.message));
 const text=()=>p.locator('body').innerText();
 const wait=ms=>p.waitForTimeout(ms??300);
 const btn=async name=>{await p.getByRole('button',{name,exact:typeof name==='string'}).first().click();await wait();};
 const shot=async n=>p.screenshot({path:join(dir,'shots',name+'-'+n+'.png'),fullPage:true});
 const db=()=>p.evaluate(()=>window.audit.persisted());
 const log=()=>p.evaluate(()=>window.audit.rpcLog);
 const dirty=()=>p.evaluate(()=>window.audit.localDirty());
 const chooseAdd=async(target)=>{
   await btn('Добавить упражнение');await p.getByPlaceholder('Поиск упражнений...').fill('Exercise '+target);await p.locator('[data-exercise-catalog-row="'+target+'"] button').last().click();await wait(400);
 };
 const chooseReplace=async(src,dst)=>{
   const source=p.locator('button[data-hold-source]').filter({hasText:'Exercise '+src}).first();
   if(await source.getAttribute('aria-expanded')!=='true')await source.click();await wait();
   await btn('Заменить');await p.getByLabel('Поиск замены').fill('Exercise '+dst);
   await p.locator('[data-exercise-catalog-row="'+dst+'"] button').last().click();await wait(300);
 };
 try{
  await p.goto('http://localhost/fixture.html');await p.evaluate(()=>window.audit.ready);
  await p.evaluate(w=>window.audit.reset('progression',{reload:w}),initial);
  await wait(450);
  const evidence=await action({p,text,wait,btn,shot,db,log,dirty,chooseAdd,chooseReplace});
  assert.equal(requests.length,0,'External network attempts');assert.deepEqual(pageErrors,[],'JS errors');
  const r={name,...evidence,requests,pageErrors,server:await db(),rpc:await log(),dirty:(await dirty()).map(x=>x.value)};results.push(r);console.log('PASS',name,r.verdict);
 }catch(e){let body;try{body=await text();await shot('test-failure');}catch{};failures.push({name,error:e.message,stack:e.stack,body,requests,pageErrors,server:await db().catch(()=>null),rpc:await log().catch(()=>null)});console.log('HARNESS FAIL',name,e.message,body?.slice(0,800));}
 finally{if(cdp){await cdp.send('Page.stopScreencast').catch(()=>{});const vdir=join(dir,'video',name);mkdirSync(vdir,{recursive:true});let list='';for(let i=0;i<frames.length;i++){const f='frame-'+String(i).padStart(6,'0')+'.jpg';writeFileSync(join(vdir,f),Buffer.from(frames[i].data,'base64'));list+="file '"+f+"'\n"+'duration '+Math.max(.04,Math.min(5,((frames[i+1]?.t??frames[i].t+500)-frames[i].t)/1000))+'\n';}if(frames.length){list+="file 'frame-"+String(frames.length-1).padStart(6,'0')+".jpg'\n";writeFileSync(join(vdir,'frames.txt'),list);}}await ctx.close();}
}

try{
 await runCase('completed-explicit-history-delete',seed('completed',[true,true]),async({p,text,wait,btn,shot,db,log})=>{
   await btn('Исправить результаты');await p.locator('button[data-hold-source]').first().click();await wait();
   let question='';p.once('dialog',async d=>{question=d.message();await d.dismiss();});await btn('Удалить');
   assert.match(question,/выполненных результатов: 2/);assert.equal((await log()).length,0);assert.equal((await db()).workout_exercises.length,1);
   p.once('dialog',async d=>{question=d.message();await d.accept();});await btn('Удалить');
   const requests=await log();assert.equal(requests.length,1);assert.equal(requests[0].c,'delete_history_exercise');assert.deepEqual(requests[0].payload.expected_set_ids,['s0','s1']);assert.equal(requests[0].payload.confirm_history,true);
   const w=await db();assert.equal(w.status,'completed');assert.equal(w.workout_exercises.length,0);assert.equal(w.completed_at,'2027-01-01T11:00:00Z');
   await btn('Сохранить исправления');await p.getByText('Исправить результаты',{exact:true}).waitFor();await shot('completed-empty-summary');
   return {verdict:'PASS explicit cancellation and confirmed narrow historical delete, status/timestamp unchanged, no plan',dialog:question};
 });
 await runCase('completed-explicit-history-set-delete',seed('completed',[true,true]),async({p,wait,btn,db,log})=>{
   await btn('Исправить результаты');await p.locator('button[data-hold-source]').first().click();await wait();
   let msg='';p.once('dialog',async d=>{msg=d.message();await d.dismiss();});await btn('Удалить подход');assert.match(msg,/выполненный результат/);assert.equal((await log()).length,0);
   p.once('dialog',d=>d.accept());await btn('Удалить подход');const req=(await log())[0];assert.equal(req.c,'delete_history_set');assert.deepEqual(req.payload.expected_completed_ids,['s0','s1']);assert.equal(req.payload.confirm_history,true);
   const w=await db();assert.equal(w.status,'completed');assert.deepEqual(w.workout_exercises[0].workout_exercise_sets.map(s=>s.id),['s1']);return {verdict:'PASS confirmed historical set deletion remains completed'};
 });
 await runCase('completed-safe-append-not-relabel',seed('completed',[true,true]),async({p,wait,btn,db,log,shot,chooseReplace})=>{
   await btn('Исправить результаты');await chooseReplace('A','B');assert.equal(await p.getByRole('button',{name:/Заменить оставшиеся/}).count(),0);
   await shot('explicit-append-option');await btn('Добавить отдельно «Exercise B»');await p.locator('button[data-hold-source]').filter({hasText:'Exercise B'}).waitFor();
   const w=await db();assert.deepEqual(w.workout_exercises.map(e=>e.exercise_id),['A','B']);assert.deepEqual(w.workout_exercises[0].workout_exercise_sets.map(s=>s.id),['s0','s1']);assert.equal((await log())[0].c,'append_exercise');await btn('Сохранить исправления');return {verdict:'PASS completed performed exercise not relabeled; explicit separate append'};
 });
 await runCase('completed-lost-reply-remount-visible',seed('completed',[true,true]),async({p,text,wait,btn,shot,db,log,dirty,chooseReplace})=>{
   await btn('Исправить результаты');await p.evaluate(()=>window.audit.fault({command:'append_exercise',when:'after',blockAfter:true}));await chooseReplace('A','B');await btn('Добавить отдельно «Exercise B»');await p.locator('[data-workout-recovery-preview]').waitFor();assert.equal((await db()).workout_exercises.length,2);
   await p.evaluate(()=>{window.audit.rejectRead=true;window.audit.reopen();});await p.locator('[data-recovery-exercise="ex-a"]').waitFor();await wait(300);assert.equal(await p.locator('[data-workout-summary]').count(),0);assert.match(await text(),/40 кг/);await shot('retained-rows-on-read-failure');
   await btn('Повторить сохранение');assert.equal(await p.locator('[data-recovery-exercise="ex-a"]').count(),1);assert(!/Они остаются на этом экране/.test(await text()));await shot('retry-visible');
   await p.evaluate(()=>window.audit.blockNetwork(false));await btn('Повторить сохранение');await p.getByText('Исправить результаты',{exact:true}).waitFor();
   const ops=(await log()).filter(x=>x.c==='append_exercise');assert.equal(new Set(ops.map(x=>x.oid)).size,1);assert.equal(ops.filter(x=>x.phase==='replayed').length,1);assert.equal((await db()).workout_exercises.length,2);return {verdict:'PASS dirty completed remount/read failure retains visible local values, same nonce recovery'};
 },{record:true});
 await runCase('atomic-split-note-loss-reply',seed('planned',[true,false,false]),async({p,wait,btn,db,log,chooseReplace})=>{
   await p.evaluate(()=>window.audit.fault({command:'replace',when:'after'}));await chooseReplace('A','B');await btn(/Заменить оставшиеся/);await p.locator('button[data-hold-source]').filter({hasText:'Exercise B'}).waitFor();await wait(500);
   const w=await db();assert.deepEqual(w.workout_exercises.map(e=>e.exercise_id),['A','B']);assert.equal(w.workout_exercises[0].notes,'Source note — never copy to destination');assert.equal(w.workout_exercises[1].notes,'');assert.deepEqual(w.workout_exercises[1].workout_exercise_sets.map(s=>[s.id,s.weight,s.reps]),[['s1',null,0],['s2',null,0]]);const ops=await log();assert.deepEqual(ops.map(x=>x.c),['replace','replace']);assert.equal(new Set(ops.map(x=>x.oid)).size,1);assert.equal(ops[1].phase,'replayed');return {verdict:'PASS atomic split + lost reply preserves blank B note and source identity, no separate snapshot'};
 });
 await runCase('atomic-replace-conflict-original',seed('planned',[true,false,false]),async({p,text,wait,btn,db,log,chooseReplace,shot})=>{
   await p.evaluate(()=>window.audit.fault({command:'replace',when:'before',status:409,code:'PT409',persist:true}));await chooseReplace('A','B');await btn(/Заменить оставшиеся/);await p.locator('[data-recovery-exercise="ex-a"]').waitFor();
   const w=await db();assert.deepEqual(w.workout_exercises.map(e=>e.exercise_id),['A']);assert.deepEqual(w.workout_exercises[0].workout_exercise_sets.map(s=>s.weight),[40,60,80]);assert.deepEqual((await log()).map(x=>x.c),['replace']);await shot('original-intact');return {verdict:'PASS rejected atomic replacement never persists intermediate neutralization'};
 });
 await runCase('atomic-full-roundtrip',seed('planned',[false,false,false]),async({p,wait,btn,db,log,chooseReplace})=>{
   await chooseReplace('A','B');await p.locator('button[data-hold-source]').filter({hasText:'Exercise B'}).waitFor();const changed=await db();assert.deepEqual(changed.workout_exercises[0].workout_exercise_sets.map(s=>s.weight),[null,null,null]);await chooseReplace('B','A');await p.locator('button[data-hold-source]').filter({hasText:'Exercise A'}).waitFor();const w=await db();assert.deepEqual(w.workout_exercises[0].workout_exercise_sets.map(s=>s.weight),[40,60,80]);assert.deepEqual(w.workout_exercises[0].workout_exercise_sets.map(s=>s.id),['s0','s1','s2']);assert.deepEqual((await log()).map(x=>x.c),['replace','replace']);return {verdict:'PASS full replacement A→B→A one atomic RPC per transition, original values recovered by same set IDs'};
 });
 await runCase('new-client-old-backend-gate',seed('completed',[true,true]),async({p,wait,btn,db,log,chooseReplace})=>{
   await btn('Исправить результаты');await p.evaluate(()=>window.audit.serverVersion(0));await chooseReplace('A','B');await btn('Добавить отдельно «Exercise B»');await p.locator('[data-workout-recovery-preview]').waitFor();assert.equal((await db()).workout_exercises.length,1);assert.equal((await log()).length,0);return {verdict:'PASS new UI on old backend sends no mutate_workout_atomic request'};
 });
 await runCase('old-client-new-backend-gate',seed('completed',[true,true]),async({p,db,log})=>{
   const r=await p.evaluate(async()=>window.audit.rpc('mutate_workout_atomic',{p_workout_id:'a',p_expected_revision:'1',p_operation_id:crypto.randomUUID(),p_command:'append_exercise',p_payload:{measurement_version:1,exercise_id:'B',sets:1,reps:10,rest:90}}).abortSignal(new AbortController().signal));
   assert.equal(r.status,426);assert.equal((await db()).workout_exercises.length,1);assert.equal((await log())[0].phase,'protocol-rejected');return {verdict:'PASS synthetic new backend rejects old unknown nonce; native contract audited separately'};
 });
 await runCase('journal-only-exact-old-replay-remount',seed('completed',[true,true]),async({p,wait,btn,db,log,text,shot})=>{
   await p.getByText('Исправить результаты',{exact:true}).waitFor();const operation=await p.evaluate(()=>window.audit.seedOldJournal(true));assert.equal((await db()).workout_exercises.length,2);
   await p.evaluate(()=>window.audit.reopen());await p.getByText(/Найден незавершённый запрос/).waitFor();await wait(500);assert.equal((await log()).length,1);
   await p.evaluate(()=>window.audit.reopen());await p.getByText(/Найден незавершённый запрос/).waitFor();await wait(500);assert.equal((await log()).length,1);assert.match(await text(),/Полная копия правок может отсутствовать/);await shot('journal-provenance-after-second-remount');
   await btn('Повторить сохранение');await p.getByText('Исправить результаты',{exact:true}).waitFor();const ops=await log();assert.equal(ops.length,2);assert.equal(ops[1].oid,operation.operationId);assert.deepEqual(ops[1].payload,operation.payload);assert.equal((await db()).workout_exercises.length,2);return {verdict:'PASS journal-only old exact nonce survives multiple remounts, no auto replay, explicit identical replay'};
 });
 await runCase('ambiguous-journal-no-write',seed('completed',[true,true]),async({p,wait,btn,db,log,text,shot})=>{
   await p.getByText('Исправить результаты',{exact:true}).waitFor();await p.evaluate(async()=>{await window.audit.seedOldJournal(false);await window.audit.seedOldJournal(false);window.audit.reopen();});
   await p.getByText(/Найдено несколько незавершённых запросов/).waitFor();assert.equal(await p.getByRole('button',{name:'Повторить сохранение'}).count(),0);await btn('Посмотреть изменения');assert.equal(await p.getByRole('button',{name:'Открыть сохранённую версию'}).count(),0);assert.equal(await p.getByRole('button',{name:'Скачать журнал запросов'}).count(),1);assert.equal((await log()).length,0);await shot('ambiguous-no-overwrite');return {verdict:'PASS ambiguous journal gives review/export but no automatic choice or mutation'};
 });

 await runCase('builder-single-journal-readonly-replay',seed('planned',[false,false]),async({p,text,wait,btn,db,log,shot})=>{
   const op=await p.evaluate(async()=>{const j=await window.audit.seedOldJournal(true);window.audit.reopenExistingBuilder();return j;});
   await p.getByText(/Найден незавершённый запрос/).waitFor();await wait(300);assert.equal((await log()).length,1);assert(await p.getByPlaceholder('Название тренировки (напр., Верх тяга)').isDisabled());
   await p.evaluate(()=>window.audit.reopenExistingBuilder());await p.getByText(/Найден незавершённый запрос/).waitFor();await wait(300);assert.equal((await log()).length,1);
   await btn('Посмотреть серверную версию');await p.getByText('Серверная версия (только просмотр)',{exact:true}).waitFor();assert.equal(await p.getByRole('button',{name:'Сверить и загрузить серверную версию'}).count(),0);await p.getByRole('button',{name:'Закрыть',exact:true}).last().click();await wait();
   await btn('Проверить исход запроса и загрузить сохранённое');await wait(500);assert.equal((await log()).length,2);assert.equal((await log())[1].oid,op.operationId);assert.deepEqual((await log())[1].payload,op.payload);assert.equal((await db()).workout_exercises.length,2);assert.equal(await p.getByText(/Найден незавершённый запрос/).count(),0);
   return {verdict:'PASS builder keeps single journal provenance across remount, only explicit exact replay, no duplicate'};
 });
 await runCase('builder-ambiguous-journal-no-resave',seed('planned',[false,false]),async({p,text,wait,btn,db,log,shot})=>{
   await p.evaluate(async()=>{await window.audit.seedOldJournal(false);await window.audit.seedOldJournal(false);window.audit.reopenExistingBuilder();});await p.getByText(/Найдено несколько незавершённых запросов/).waitFor();
   assert.equal(await p.getByRole('button',{name:'Проверить исход запроса и загрузить сохранённое'}).count(),0);assert(await p.getByPlaceholder('Название тренировки (напр., Верх тяга)').isDisabled());assert.equal(await p.getByRole('button',{name:'Скачать черновик и журнал'}).count(),1);
   await btn('Посмотреть серверную версию');assert.equal(await p.getByRole('button',{name:'Сверить и загрузить серверную версию'}).count(),0);assert.equal((await log()).length,0);await shot('read-only-journal');return {verdict:'PASS builder ambiguous journal does not save or adopt; export/review available'};
 });

 await runCase('rejected-structural-retry-exact',seed('completed',[true,true]),async({p,text,wait,btn,db,log,chooseReplace})=>{
   await btn('Исправить результаты');await p.evaluate(()=>window.audit.fault({command:'append_exercise',when:'before',status:403,code:'42501'}));await chooseReplace('A','B');await btn('Добавить отдельно «Exercise B»');await p.locator('[data-workout-recovery-preview]').waitFor();assert.equal((await db()).workout_exercises.length,1);
   await btn('Повторить сохранение');await p.locator('button[data-hold-source]').filter({hasText:'Exercise B'}).waitFor();await btn('Сохранить исправления');await p.getByText('Исправить результаты',{exact:true}).waitFor();const ops=await log();assert.deepEqual(ops.map(x=>[x.c,x.phase]),[['append_exercise','rejected-before'],['append_exercise','committed']]);assert.equal(ops[0].oid,ops[1].oid);assert.equal((await db()).workout_exercises.length,2);return {verdict:'PASS explicit Retry after known structural rejection retries same intent and never falsely confirms generic snapshot'};
 });

 await runCase('builder-orphan-new-plan-blocked',seed('planned',[false,false]),async({p,text,wait,log,shot})=>{
   await p.evaluate(()=>window.audit.reopenNewBuilderWithOrphan());await p.getByText(/Найден незавершённый запрос на создание тренировки/).waitFor();
   assert(await p.getByRole('button',{name:'Сохранить',exact:true}).isDisabled());assert.equal(await p.getByRole('button',{name:'Проверить исход запроса и загрузить сохранённое'}).count(),0);assert.equal(await p.getByRole('button',{name:'Скачать черновик и журнал'}).count(),1);await wait(300);assert.equal((await log()).length,0);await shot('unknown-create-blocks-duplicate');return {verdict:'PASS orphan unbound new plan journal blocks unrelated creation; no silent selection or mutation, export exposed'};
 });
}finally{await b.close();writeFileSync(join(dir,'test-results.json'),JSON.stringify({results,failures},null,2));console.log('Result cases',results.length,'failures',failures.length);if(failures.length)process.exitCode=1;}
