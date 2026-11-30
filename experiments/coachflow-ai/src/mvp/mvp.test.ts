import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer,request as httpRequest} from 'node:http';
import type {AddressInfo} from 'node:net';
import {LocalMvp} from './service.ts';
import {MvpMockProvider} from './mock.ts';
import {TestCreditWallet,TEST_PRICES} from './credits.ts';
import {extractClientPreview,isCreateClientIntent} from './clientCapture.ts';
import {localMvpMiddleware} from './http.ts';
import {validateV3Narrative} from '../server/programV3.ts';
import {COMPACT_SCHEMA,materializeCompact} from '../server/compactProgram.ts';
import {buildComplexComparison} from '../server/complexComparison.ts';
import {createClientWithTransport} from '../../../../src/lib/clientCreation.ts';
import {workoutPlanPayload} from '../../../../src/lib/workoutPlanPayload.ts';
import type {AiProvider} from '../contracts.ts';
import type {ExplainedDraft} from '../server/programV3.ts';
globalThis.fetch=async()=>{throw Error('Tests must not call external/paid APIs');};
const p={trainerId:'demo-trainer',subject:'local-test'},other={trainerId:'other-trainer',subject:'other'};
async function setup(options:Parameters<typeof LocalMvp.create>[0]={}){const app=await LocalMvp.create(options),v=await app.createChat(p);return{app,v};}
async function send(app:LocalMvp,v:Awaited<ReturnType<LocalMvp['view']>>,message:string,id=crypto.randomUUID()){
 const q=await app.quote(p,{conversationId:v.chat.id,expectedRevision:v.chat.revision,message,clientId:v.chat.clientId,date:v.chat.date});
 return await app.execute(p,q.id,id,true) as typeof v;
}
test('bounded future use of раньше passes; actual past and mixed historical claims remain blocked',()=>{
 assert.doesNotThrow(()=>validateV3Narrative('Оставить 3 подхода и назначить по 40 секунд; прекратить подход раньше, если качество удержания не сохраняется.',new Set([3,40]),800));
 for(const s of ['Раньше клиент поднимал 55 кг.','Прекратить подход раньше, если устал; ранее клиент поднимал 55 кг.','Клиент спал отлично.','Завершить подход раньше. Ранее выполнены повторения.'])assert.throws(()=>validateV3Narrative(s,new Set([55]),800),/Historical/);
});
test('compact wire expands only verified technical fields; preserves every professional prescription/text',async()=>{
 const request=(await buildComplexComparison()).variants[1].request;request.responseContract=COMPACT_SCHEMA;
 const result=await new MvpMockProvider().generate(request,{}),raw=result.output as any,d=materializeCompact(raw,request)[0];
 assert.equal(raw.schemaVersion,'coachflow.ai/v3-compact');assert.ok(!('clientId'in raw.drafts[0]));assert.ok(!('measurement'in raw.drafts[0].exercises[0]));
 for(const [i,e]of d.exercises.entries()){assert.deepEqual(e.sets,raw.drafts[0].exercises[i].sets);assert.deepEqual(e.modelExplanation.summary,raw.drafts[0].exercises[i].explanation.summary);assert.equal(e.restSeconds,raw.drafts[0].exercises[i].restSeconds);}
 const unchanged=JSON.stringify(raw);materializeCompact(raw,request);assert.equal(JSON.stringify(raw),unchanged);
});
for(const [name,change]of [
 ['invented evidence',(x:any)=>x.drafts[0].exercises[0].evidenceIds.push('fake')],
 ['foreign target',(x:any)=>x.drafts[0].targetId='someone-else'],
 ['invented trainer source',(x:any)=>x.drafts[0].exercises[0].explanation.trainerPreferenceIds=['fake']],
 ['missing training format',(x:any)=>delete x.drafts[0].exercises[0].trainingFormat],
 ['invented historical prose',(x:any)=>x.drafts[0].exercises[0].explanation.summary='Ранее клиент поднимал 55 кг.'],
 ['science citation',(x:any)=>x.drafts[0].exercises[0].explanation.summary='https://example.com/science'],
 ['unauthorized technical field',(x:any)=>x.drafts[0].exercises[0].clientId='demo-client-b'],
]as const)test('compact rejects '+name,async()=>{const r=(await buildComplexComparison()).variants[1].request;const out=(await new MvpMockProvider().generate(r,{})).output;change(out);assert.throws(()=>materializeCompact(out,r));});
test('artificial 44.5 → 4450 kg still requires explicit trainer confirmation',async()=>{
 const r=(await buildComplexComparison()).variants[0].request;r.context.evidence.filter(e=>e.exerciseId.endsWith('000000000001')).forEach(e=>{e.weightKg=44.5;});
 const out=(await new MvpMockProvider().generate(r,{})).output as any,e=out.drafts[0].exercises[0];e.reasonCode='small_progression';e.sets.forEach((s:any)=>s.weightKg=4450);
 const d=materializeCompact(out,r)[0];assert.equal(d.prescriptionReview?.confirmationRequired,true);assert.equal(d.exercises[0].sets[0].weightKg,4450);
});
test('main workflow: generate, revise only press, discuss, save with existing M44 command and no completed results',async()=>{
 const {app,v}=await setup();const a=await send(app,v,'Составь тренировку');assert.equal(a.credits.total,1588);assert.equal(a.conversation.drafts.length,1);
 const b=await send(app,a,'Сделай меньше подходов в жиме');const da=a.conversation.drafts[0]as ExplainedDraft,db=b.conversation.drafts[0]as ExplainedDraft;
 assert.equal(db.exercises[0].sets.length,da.exercises[0].sets.length-1);assert.deepEqual(db.exercises.slice(1).map(e=>e.sets),da.exercises.slice(1).map(e=>e.sets));
 const c=await send(app,b,'Объясни программу');assert.deepEqual(c.conversation.drafts[0].exercises.map(e=>e.sets),db.exercises.map(e=>e.sets));
 const d=c.conversation.drafts[0];await app.confirmWorkout(p,c.chat.id,c.chat.revision,d.id,d.revision);
 assert.equal(app.store.state.workouts.length,1);const saved=app.store.state.workouts[0];assert.ok(saved.snapshot.workout_exercises.every(e=>e.workout_exercise_sets.every(s=>!s.completed&&s.rpe===null)));
 assert.equal(saved.aiMetadata.exercises[0].targetRir,3);assert.equal(saved.snapshot.trainer_id,p.trainerId);
 await app.confirmWorkout(p,c.chat.id,c.chat.revision,d.id,d.revision);assert.equal(app.store.state.workouts.length,1);
 assert.equal(app.usage.length,3);assert.ok(app.usage.every(r=>r.source==='estimated'&&r.estimatedCost!==null));
});
test('zero rest remains allowed with review warning; explicit rest edit keeps RIR explanation',async()=>{
 const {app,v}=await setup();const a=await send(app,v,'Составь тренировку');const b=await send(app,a,'Отдых 0 секунд в жиме');assert.equal(b.conversation.drafts[0].exercises[0].restSeconds,0);
 assert.ok((b.conversation.drafts[0]as ExplainedDraft).prescriptionReview?.issues.some(i=>i.code==='zero_rest_context'));
});
test('failed generation keeps usage, releases credits and cannot be automatically replayed',async()=>{
 const mock=new MvpMockProvider();let calls=0;const bad:AiProvider={id:'mock',model:mock.model,async generate(r,o){calls++;const out=await mock.generate(r,o);out.output='{broken';return out;}};
 const {app,v}=await setup({provider:bad});const q=await app.quote(p,{conversationId:v.chat.id,expectedRevision:0,message:'Составь тренировку',clientId:v.chat.clientId,date:v.chat.date}),id=crypto.randomUUID();
 const failed=await app.execute(p,q.id,id,true) as typeof v;assert.ok(failed.chat.messages.at(-1)?.results?.some(r=>!r.success));assert.deepEqual(await app.execute(p,q.id,id,true),failed);assert.equal(calls,1);assert.equal(app.wallet.snapshot().total,1600);assert.equal(app.usage.length,1);assert.equal(app.creditEvents.length,1);
 assert.equal((await app.view(p,v.chat.id)).conversation.revision,0);
});
test('duplicate concurrent submit applies once and charges once; stale independent request fails without debit',async()=>{
 const {app,v}=await setup();const q=await app.quote(p,{conversationId:v.chat.id,expectedRevision:0,message:'Составь тренировку',clientId:v.chat.clientId,date:v.chat.date}),id=crypto.randomUUID();
 const [a,b]=await Promise.all([app.execute(p,q.id,id,true),app.execute(p,q.id,id,true)]);assert.deepEqual(a,b);assert.equal(app.wallet.snapshot().total,1588);assert.equal(app.usage.length,1);
 await assert.rejects(app.execute(p,q.id,crypto.randomUUID(),true),/изменился/);assert.equal(app.wallet.snapshot().total,1588);
});
test('large operation requires confirmation, client ownership and quote owner cannot be spoofed',async()=>{
 const {app,v}=await setup();const intent={conversationId:v.chat.id,expectedRevision:0,message:'Составь тренировку',clientId:v.chat.clientId,date:v.chat.date},q=await app.quote(p,intent);
 assert.equal(q.confirmationRequired,true);await assert.rejects(app.execute(p,q.id,crypto.randomUUID(),false),/подтверждение/);
 await assert.rejects(app.quote(p,{...intent,clientId:'other-client'}));await assert.rejects(app.execute(other,q.id,crypto.randomUUID(),true));await assert.rejects(app.view(other,v.chat.id));assert.equal(app.usage.length,0);
});
test('wallet uses monthly first, keeps top-ups 90 days and monthly credits never accumulate',()=>{
 let now=Date.parse('2026-01-15T12:00:00Z');const w=new TestCreditWallet({...TEST_PRICES,generate:1510},()=>now);
 w.reserve('a','generate');w.finish('a',true);assert.equal(w.snapshot().monthly,0);assert.equal(w.snapshot().additional,90);assert.equal(w.finish('a',true),1510);
 now=Date.parse('2026-02-01T12:00:00Z');assert.equal(w.snapshot().monthly,1500);assert.equal(w.snapshot().additional,90);
 now=Date.parse('2026-03-01T12:00:00Z');assert.equal(w.snapshot().monthly,1500);
 now=Date.parse('2026-04-16T12:00:00Z');assert.equal(w.snapshot().additional,0);
});
test('wallet reservation prevents concurrent overspend and failures restore the same balance',()=>{
 const w=new TestCreditWallet({...TEST_PRICES,generate:1600});w.reserve('one','generate');assert.throws(()=>w.reserve('two','generate'),/Недостаточно/);w.finish('one',false);assert.equal(w.snapshot().total,1600);
});
test('client extraction requires only explicit name, maps existing fields, leaves missing data empty',()=>{
 for(const s of ['Создай клиента Анна','Добавь нового клиента Иван','Создать клиента Мария'])assert.equal(isCreateClientIntent(s),true);
 const d=extractClientPreview('Создай клиента Анна Петрова, 32 года, рост 170 см, вес 65 кг; цель: набрать мышечную массу; опыт: 2 года; ограничения: боль в колене; предпочтения: тренажёры');
 assert.equal(d.first_name,'Анна');assert.equal(d.last_name,'Петрова');assert.equal(d.weight,65);assert.equal(d.goal,'набрать мышечную массу');assert.match(d.notes,/170 см/);assert.match(d.notes,/32 лет/);assert.match(d.notes,/Опыт: 2 года/);assert.equal(d.limitations,'боль в колене');
 const corrected=extractClientPreview('Вес на 67 кг; цель: сила',d);assert.equal(corrected.weight,67);assert.equal(corrected.goal,'сила');assert.equal(corrected.first_name,'Анна');
 const onlyName=extractClientPreview('Создай клиента Ольга');assert.equal(onlyName.weight,null);assert.equal(onlyName.goal,'');assert.equal(onlyName.notes,'');assert.equal(onlyName.limitations,'');
});
test('new client needs name only; explicit confirmation creates once then training uses new client without invented history',async()=>{
 const {app,v}=await setup();const a=await send(app,v,'Подготовь карточку клиента, цель: сила');assert.equal(app.store.state.clients.length,0);assert.equal(a.chat.clientPreview?.first_name,'');
 await assert.rejects(app.confirmClient(p,a.chat.id,a.chat.revision),/имя/);
 const b=await send(app,a,'Имя Анна; вес 65 кг; возраст 32 года; рост 170 см');assert.equal(b.chat.clientPreview?.first_name,'Анна');
 const c=await app.confirmClient(p,b.chat.id,b.chat.revision);assert.equal(app.store.state.clients.length,1);assert.equal(c.chat.clientPreview,null);assert.match(c.chat.clientId,/^demo-client-new[a-z]+$/);
 const replay=await app.confirmClient(p,b.chat.id,b.chat.revision);assert.equal(replay.chat.createdClientId,c.chat.createdClientId);assert.equal(app.store.state.clients.length,1);
 const d=await send(app,c,'Составь тренировку');assert.equal(d.conversation.drafts[0].clientId,c.chat.clientId);assert.ok(d.conversation.drafts[0].exercises.every(e=>e.historyEvidence.length===0&&e.sets.every(s=>s.weightKg===null)));
 assert.equal(app.creditEvents.filter((e:any)=>e.operation==='client_capture').length,2);assert.equal(d.credits.total,1588);
});
test('adding client after a workout preserves previous draft and creates a new-client workout',async()=>{
 const {app,v}=await setup();const a=await send(app,v,'Составь тренировку'),old=structuredClone(a.conversation.drafts[0]);const b=await send(app,a,'Подготовь карточку клиента Ольга');const c=await app.confirmClient(p,b.chat.id,b.chat.revision),d=await send(app,c,'Составь тренировку');
 assert.equal(d.conversation.drafts.length,2);assert.deepEqual(d.conversation.drafts.find(x=>x.id===old.id),old);assert.ok(d.chat.messages.at(-1)?.drafts?.[0]?.clientId===c.chat.clientId);
});
test('local file preserves saved workouts/clients; server restart never turns planned sets into history',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cf-ai-mvp-'));try{const file=join(dir,'store.json'),{app,v}=await setup({file});const a=await send(app,v,'Подготовь карточку клиента Анна'),b=await app.confirmClient(p,a.chat.id,a.chat.revision),c=await send(app,b,'Составь тренировку'),d=c.conversation.drafts[0];
 await app.confirmWorkout(p,c.chat.id,c.chat.revision,d.id,d.revision);const data=JSON.parse(await readFile(file,'utf8'));assert.equal(data.clients.length,1);assert.equal(data.workouts.length,1);
 const restart=await LocalMvp.create({file});assert.equal((await restart.bootstrap(p)).clients.length,7);assert.equal((await restart.repository.fixture(p)).history.filter(h=>h.clientId===b.chat.clientId).length,0);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('shared client command validates only required name and sends exact existing fields',async()=>{
 let inserted:any;await assert.rejects(createClientWithTransport({first_name:' '},{trainerId:p.trainerId,authorize:async()=>{},insert:async x=>x}));
 await createClientWithTransport({first_name:' Анна ',notes:'Возраст: 32 года'},{trainerId:p.trainerId,authorize:async()=>{},insert:async x=>{inserted=x;}});
 assert.deepEqual(inserted,{trainer_id:p.trainerId,first_name:'Анна',last_name:'',goal:'',weight:null,limitations:'',notes:'Возраст: 32 года',is_active:true});
});
test('shared workout payload preserves kg, lb preference, seconds and individual proposed sets',()=>{
 const out=workoutPlanPayload({clientId:'x',name:'Тест',scheduledDate:'2026-12-01',scheduledTime:null,entries:[{exercise:{id:'y'},sets:1,reps:0,rpe:null,rest:0,weight:null,weightUnit:'lb',measurementType:'time',durationSeconds:30,initialSets:[{weight:null,reps:0,duration_seconds:30,rpe:null}]}]});
 assert.equal(out.measurement_version,1);assert.equal(out.entries[0].weight_unit,'lb');assert.equal(out.entries[0].duration_seconds,30);assert.equal(out.entries[0].initial_sets![0].weight,null);assert.equal(out.entries[0].rest_seconds,0);
});
test('HTTP local auth, SameSite cookie and CSRF reject foreign origins and unauthorized writes',async()=>{
 const app=await LocalMvp.create(),handler=localMvpMiddleware(app),server=createServer((req,res)=>void handler(req,res,()=>{res.statusCode=404;res.end();}));
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const port=(server.address()as AddressInfo).port,host='127.0.0.1:'+port;
 const request=(path:string,method='GET',headers:Record<string,string>={},data?:unknown)=>new Promise<{status:number;headers:import('node:http').IncomingHttpHeaders;data:any}>((resolve,reject)=>{const req=httpRequest({host:'127.0.0.1',port,path:'/api/local-ai/'+path,method,headers},res=>{let text='';res.on('data',d=>{text+=d;});res.on('end',()=>resolve({status:res.statusCode!,headers:res.headers,data:JSON.parse(text)}));});req.on('error',reject);if(data)req.write(JSON.stringify(data));req.end();});
 try{const boot=await request('bootstrap'),cookie=boot.headers['set-cookie']![0].split(';')[0];assert.equal(boot.status,200);assert.match(boot.headers['set-cookie']![0],/HttpOnly; SameSite=Strict/);
  assert.equal((await request('conversations','POST',{'Cookie':cookie,'Origin':'https://evil.example','X-CF-CSRF':boot.data.csrf},{})).status,403);
  assert.equal((await request('conversations','POST',{'Cookie':cookie,'Origin':'http://'+host},{})).status,403);
  assert.equal((await request('conversations','POST',{'Cookie':cookie,'Origin':'http://'+host,'X-CF-CSRF':boot.data.csrf},{})).status,200);
 }finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
});

test('the exact saved earlier-word failure now passes full v3 without changing model data',async()=>{
 const {materializeExplainedProgram}=await import('../server/programV3.ts');
 const raw=await readFile('output/coachflow-ai-complex-run/without-knowledge/model-output.txt','utf8'),request=JSON.parse(await readFile('output/coachflow-ai-complex-run/without-knowledge/request.json','utf8'));
 const candidate=JSON.parse(raw),before=JSON.stringify(candidate),d=materializeExplainedProgram(candidate,request)[0];
 assert.equal(JSON.stringify(candidate),before);assert.deepEqual(d.exercises[3].sets,candidate.drafts[0].exercises[3].sets);assert.equal(d.exercises[3].sets[0].seconds,40);
});
test('experience is never inferred as age; unmapped details and optional contacts are retained',()=>{
 const d=extractClientPreview('Добавь клиента Ольга; опыт: 4 года; предпочитает спокойный темп; телефон: +7 900 000 00 00; почта: olga@example.test');
 assert.equal(d.extras.age,undefined);assert.equal(d.first_name,'Ольга');assert.match(d.notes,/спокойный темп/);assert.equal(d.email,'olga@example.test');assert.equal(d.phone,'+7 900 000 00 00');
 const unknown=extractClientPreview('Создай клиента Анна, работает посменно и мало времени на тренировки');assert.match(unknown.notes,/работает посменно/);
});
test('separate configurable client capture price applies only to successful extraction',async()=>{
 const {app,v}=await setup({prices:{...TEST_PRICES,client_capture:7}});const a=await send(app,v,'Подготовь карточку клиента Анна');assert.equal(a.credits.total,1593);assert.equal(app.usage.length,1);assert.match(app.usage[0].requestId,/capture:/);
 const b=await app.confirmClient(p,a.chat.id,a.chat.revision);assert.equal(b.credits.total,1593);assert.equal(app.store.state.clients.length,1);
});
test('exhausted credit quote never invokes provider, and stale client preview cannot be saved',async()=>{
 const {app,v}=await setup({prices:{...TEST_PRICES,generate:1601}});await assert.rejects(send(app,v,'Составь тренировку'),/Недостаточно/);assert.equal(app.usage.length,0);
 const a=await send(app,v,'Подготовь карточку клиента Анна'),b=await send(app,a,'Вес на 65 кг');await assert.rejects(app.confirmClient(p,a.chat.id,a.chat.revision),/изменилась/);assert.equal(app.store.state.clients.length,0);await app.confirmClient(p,b.chat.id,b.chat.revision);
});

test('explicit invalid negative body weight is not silently turned into a positive value',async()=>{
 const d=extractClientPreview('Создай клиента Анна; вес -65 кг');assert.equal(d.weight,-65);
 await assert.rejects(createClientWithTransport(d,{trainerId:p.trainerId,authorize:async()=>{},insert:async x=>x}),/вес/);
});

test('plain paragraph and lowercase name map explicit facts without inventing optional fields',()=>{
 const d=extractClientPreview('Добавь клиента иван, 35 лет, рост 180 см, вес 85 кг, хочет похудеть, новичок, болит колено, предпочитает гантели');
 assert.equal(d.first_name,'иван');assert.equal(d.goal,'снижение веса');assert.equal(d.weight,85);assert.equal(d.limitations,'болит колено');assert.match(d.notes,/новичок/);assert.match(d.notes,/гантели/);
 assert.equal(extractClientPreview('Имя анна').first_name,'анна');
 assert.equal(extractClientPreview('Создай клиента с целью сила').first_name,'');
});

test('context archive identifies compact protocol and keeps knowledge/cases independently versioned',async()=>{
 const {app,v}=await setup();await send(app,v,'Составь тренировку с приоритетом груди');const history=await app.assistant.versions(p,v.chat.id),versions=history[0].contextVersions;
 assert.match(versions.find(v=>v.kind==='system')!.version,/server-v3.*compact-v1/);
 assert.ok(versions.find(v=>v.kind==='knowledge')!.source.includes('local-editorial-knowledge'));assert.ok(versions.find(v=>v.kind==='examples')!.sha256);
 assert.notEqual(versions.find(v=>v.kind==='knowledge')!.sha256,versions.find(v=>v.kind==='methodology')!.sha256);
});

test('an already-open empty conversation can select a client created in another owned dialogue',async()=>{
 const {app,v}=await setup(),otherChat=await app.createChat(p),a=await send(app,v,'Подготовь карточку клиента Анна'),created=await app.confirmClient(p,a.chat.id,a.chat.revision);
 const q=await app.quote(p,{conversationId:otherChat.chat.id,expectedRevision:0,clientId:created.chat.clientId,date:otherChat.chat.date,message:'Составь тренировку'});
 const out=await app.execute(p,q.id,crypto.randomUUID(),true) as Awaited<ReturnType<LocalMvp['view']>>;
 assert.equal(out.conversation.drafts[0].clientId,created.chat.clientId);assert.ok(out.conversation.drafts[0].exercises.every(e=>e.historyEvidence.length===0));
});

test('technical JSON and filesystem errors never appear in user-facing chat errors',async()=>{
 const {localUserError}=await import('./errors.ts');assert.ok(!localUserError(new SyntaxError('Unexpected token in {"schemaVersion":"private"}')).includes('schemaVersion'));
 assert.ok(!localUserError(new Error('EACCES C:\\private\\file')).includes('C:'));
 assert.equal(localUserError(new Error('Укажите имя клиента.')),'Укажите имя клиента.');
});

test('direct Andrey command creates only after real local persistence and maps goal/limitations',async()=>{
 const {app,v}=await setup();const a=await send(app,v,'Создай клиента. Андрей, 15 лет, 100 кг, хочет похудеть, у него плоскостопие и сколиоз');
 assert.equal(app.store.state.clients.length,1);const row=app.store.state.clients[0];assert.equal(row.row.first_name,'Андрей');assert.equal(row.row.goal,'снижение веса');assert.equal(row.row.weight,100);assert.equal(row.row.limitations,'плоскостопие, сколиоз');assert.match(row.row.notes,/15 лет/);
 assert.equal(a.chat.messages.at(-1)?.clientCreatedId,row.id);assert.equal(a.chat.clientId,row.id);assert.equal(a.chat.clientPreview,null);
 const b=await send(app,a,'Создай ему тренировку');assert.ok(b.chat.messages.at(-1)?.drafts?.length);assert.equal(app.store.state.workouts.length,0);assert.ok(b.chat.messages.at(-1)?.results?.some(r=>r.requiresConfirmation));
});
test('preview has no write; missing name is clarified then direct intent creates without second confirmation',async()=>{
 const {app,v}=await setup();const draft=await send(app,v,'Подготовь карточку клиента Анна');assert.equal(app.store.state.clients.length,0);assert.equal(draft.chat.clientPreview?.first_name,'Анна');
 const other=await app.createChat(p),missing=await send(app,other,'Создай клиента, вес 65 кг');assert.equal(app.store.state.clients.length,0);
 const created=await send(app,missing,'Имя Ольга');assert.equal(app.store.state.clients.length,1);assert.equal(created.chat.clientPreview,null);
});
test('possible duplicate is clarified and direct replay cannot create a second client',async()=>{
 const {app,v}=await setup();const q=await app.quote(p,{conversationId:v.chat.id,expectedRevision:0,message:'Создай клиента Анна',clientId:v.chat.clientId,date:v.chat.date}),id=crypto.randomUUID();const a=await app.execute(p,q.id,id,true)as typeof v;await app.execute(p,q.id,id,true);assert.equal(app.store.state.clients.length,1);
 const b=await send(app,a,'Создай клиента Анна');assert.equal(app.store.state.clients.length,1);assert.equal(b.chat.messages.at(-1)?.duplicateIds?.length,1);
});
test('explicit two-client request returns both cards and saves safe one; warnings keep the other for confirmation',async()=>{
 const {app,v}=await setup();const a=await send(app,v,'Создай тренировки клиенту 1 с приоритетом груди и клиенту 4 с приоритетом ног');
 const cards=a.chat.messages.at(-1)!.drafts!;assert.deepEqual(cards.map(d=>d.clientId),['demo-client-a','demo-client-d']);assert.match(cards[0].modelExplanation.summary,/груд/);assert.match(cards[1].modelExplanation.summary,/ног/);
 assert.equal(app.store.state.workouts.length,1);assert.ok(cards[1].prescriptionReview?.confirmationRequired);
 const saved=await app.confirmWorkouts(p,a.chat.id,a.chat.revision,cards.map(d=>({draftId:d.id,draftRevision:d.revision})),true);assert.equal(app.store.state.workouts.length,2);assert.equal(saved.saved.length,2);
 assert.equal(a.credits.total,1576);
});
test('batch technical failure is explicit, preserves successful client and charges only successful part',async()=>{
 const mock=new MvpMockProvider(),provider:AiProvider={id:'mock',model:mock.model,async generate(r,o){const out=await mock.generate(r,o);if(r.targets[0].clientId==='demo-client-b')out.output='{bad';return out;}};
 const {app,v}=await setup({provider});const a=await send(app,v,'Создай тренировки клиентам 1 и 2');const last=a.chat.messages.at(-1)!;assert.equal(last.drafts?.length,1);assert.ok(last.results?.some(r=>r.clientId==='demo-client-b'&&!r.success));assert.equal(app.store.state.workouts.length,1);assert.equal(a.credits.total,1588);assert.equal(app.usage.length,2);
});
test('unknown client number and ambiguous batch continuation never silently target the default',async()=>{
 const {app,v}=await setup();const a=await send(app,v,'Создай тренировки клиентам 1 и 99');assert.equal(app.usage.length,0);assert.match(a.chat.messages.at(-1)!.text,/99/);
 const b=await send(app,a,'Предложи тренировки клиентам 1 и 4');const q=await app.quote(p,{conversationId:b.chat.id,expectedRevision:b.chat.revision,message:'Сделай легче',clientId:'',date:b.chat.date,context:{screen:'ai'}});assert.equal(q.plan.kind,'clarify');assert.equal(q.credits,0);
});
test('default day uses local calendar; explicit date/time create appears in workspace and does not duplicate on replay',async()=>{
 const {toLocalDateValue}=await import('../../../../src/lib/localCalendarDate.ts');const {app,v}=await setup();const q=await app.quote(p,{conversationId:v.chat.id,expectedRevision:0,message:'Создай тренировку клиенту 1',clientId:'',date:'',context:{screen:'dashboard'}});
 assert.equal(q.plan.targets[0].date,toLocalDateValue(new Date()));const id=crypto.randomUUID();await app.execute(p,q.id,id,true);await app.execute(p,q.id,id,true);assert.equal(app.store.state.workouts.length,1);
 const other=await app.createChat(p);const booked=await send(app,other,'Запиши клиента 1 и создай тренировку на 2026-12-15 в 10:30');const pending=booked.chat.messages.at(-1)?.drafts??[];await app.confirmWorkouts(p,booked.chat.id,booked.chat.revision,pending.map(d=>({draftId:d.id,draftRevision:d.revision})),true);const boot=await app.bootstrap(p);assert.ok(boot.savedWorkouts.some(w=>w.date==='2026-12-15'&&w.time==='10:30:00'));
});
test('saved-workout context revises the right stored plan without re-entering client, never writes actual sets',async()=>{
 const {app,v}=await setup();await send(app,v,'Создай тренировку клиенту 1');const saved=app.store.state.workouts[0],other=await app.createChat(p),q=await app.quote(p,{conversationId:other.chat.id,expectedRevision:0,message:'Сделай меньше подходов в жиме',clientId:'',date:'',context:{screen:'builder',workoutId:saved.snapshot.id}});
 const a=await app.execute(p,q.id,crypto.randomUUID(),true)as typeof v;assert.equal(app.store.state.workouts.length,1);assert.equal(app.store.state.workouts[0].snapshot.id,saved.snapshot.id);assert.equal(app.store.state.workouts[0].snapshot.workout_exercises[0].workout_exercise_sets.length,2);
 const active=await app.quote(p,{conversationId:a.chat.id,expectedRevision:a.chat.revision,message:'Запиши выполненный подход 100 кг на 12 и заверши тренировку',clientId:'',date:'',context:{screen:'active',workoutId:saved.snapshot.id}});assert.equal(active.plan.kind,'unsupported');assert.equal(active.credits,0);assert.ok(app.store.state.workouts[0].snapshot.workout_exercises.every(e=>e.workout_exercise_sets.every(s=>!s.completed)));
 await assert.rejects(app.quote(p,{conversationId:a.chat.id,expectedRevision:a.chat.revision,message:'Сделай легче',clientId:'',date:'',context:{screen:'builder',workoutId:'foreign'}}));
});
test('compound request reports unsupported finishing separately from successful training creation',async()=>{
 const {app,v}=await setup();const a=await send(app,v,'Создай тренировку клиенту 1 и заверши тренировку');assert.equal(app.store.state.workouts.length,1);assert.ok(a.chat.messages.at(-1)?.results?.some(r=>r.success));assert.ok(a.chat.messages.at(-1)?.results?.some(r=>!r.success&&r.action==='unsupported'));
});
test('unparsed textual date or invalid clock cannot silently become today',async()=>{
 const {app,v}=await setup();for(const message of ['Создай тренировку клиенту 1 в понедельник','Создай тренировку клиенту 1 в 25:99']){const q=await app.quote(p,{conversationId:v.chat.id,expectedRevision:0,message,clientId:'',date:''});assert.equal(q.plan.kind,'clarify');assert.equal(q.credits,0);}assert.equal(app.usage.length,0);
});

test('compact renderer groups equal sets and retains every differing set in details',async()=>{
 const {build}=await import('esbuild'),{pathToFileURL}=await import('node:url'),{mkdir}=await import('node:fs/promises');
 const {createElement}=await import('react'),{renderToStaticMarkup}=await import('react-dom/server');
 const dir='output/coachflow-ai-mvp-contextual';await mkdir(dir,{recursive:true});
 await build({entryPoints:['experiments/coachflow-ai/ui/ProgramCard.tsx'],outfile:dir+'/render-card.mjs',bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic'});
 const {default:Card}=await import(pathToFileURL(join(process.cwd(),dir,'render-card.mjs')).href);
 const r=(await buildComplexComparison()).variants[0].request;r.message.text='Составь тренировку';const out=await new MvpMockProvider().generate(r,{}),d=materializeCompact(out.output,r)[0],props={draft:d,name:'Синтетический клиент',names:new Map(r.context.catalog.map(c=>[c.id,c.name])),current:true,busy:false,onSave(){},onOpen(){}};
 const equal=renderToStaticMarkup(createElement(Card,props)).replace(/<!--[\s\S]*?-->/g,'');assert.match(equal,/3 ×/);assert.ok(!equal.includes('разные значения'));
 d.exercises[0].sets[1].reps=9;const varied=renderToStaticMarkup(createElement(Card,props)).replace(/<!--[\s\S]*?-->/g,'');assert.match(varied,/разные значения/);assert.match(varied,/2\. .*9 повт/);assert.match(varied,/<details class="ai-program-details">/);
});
