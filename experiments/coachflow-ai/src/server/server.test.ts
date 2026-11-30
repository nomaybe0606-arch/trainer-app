import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join,resolve,sep } from 'node:path';
import { request as httpRequest } from 'node:http';
import type { AiProvider,CoachTurn,ProviderRequest,UsageRecord } from '../contracts.ts';
import { createFixtures } from '../fixtures.ts';
import { buildContext } from '../context.ts';
import { toCoachFlowPreview } from '../coachflowBridge.ts';
import { TimewebProvider } from '../timeweb/adapter.ts';
import { PersistentBudget } from '../timeweb/budget.ts';
import { LayeredContextBuilder,EmptyContextSource } from './context.ts';
import type { ContextSource } from './context.ts';
import { AccessDenied,MemoryProgramHistory,SyntheticTrainingRepository } from './ports.ts';
import { LocalBearerAuthenticator,ProgramMockProvider,SecureAssistantService } from './service.ts';
import type { ServiceDependencies } from './service.ts';
import { materializeProgram,PROGRAM_SCHEMA } from './program.ts';
import type { ProgramCandidate,ProgramDraft } from './program.ts';
import { BudgetUsageReceipts,FileUsageReceipts,LUNA_MODEL,lunaLedger,serverConfig,serverProvider } from './runtime.ts';
import { createAiHttpServer } from './http.ts';

globalThis.fetch=async()=>{throw Error('NETWORK DISABLED: offline tests only');};
const principal={trainerId:'demo-trainer',subject:'test-session'},other={trainerId:'other-trainer',subject:'other'};
const generate=(ids=['demo-client-a']):CoachTurn=>({kind:'generate',expectedRevision:0,targets:ids.map(clientId=>({clientId,date:'2026-11-28'})),message:{source:'text',text:'Составь тренировку'}});
async function setup(provider:AiProvider=new ProgramMockProvider(),options:Partial<ServiceDependencies>={}){
  const data=new SyntheticTrainingRepository(),receipts:UsageRecord[]=[];
  const service=new SecureAssistantService({data,provider,usage:{async append(r){receipts.push(structuredClone(r));}},...options});
  const session=await service.create(principal);return{service,data,receipts,session};
}
function alter(change:(out:ProgramCandidate,request:Readonly<ProviderRequest>)=>void):AiProvider{
  const base=new ProgramMockProvider();return{id:'mock',model:base.model,async generate(r,o){const result=await base.generate(r,o);change(result.output as unknown as ProgramCandidate,r);return result;}};
}
async function temporary(fn:(dir:string)=>Promise<void>){
  const root=resolve(tmpdir()),dir=await mkdtemp(join(root,'coachflow-server-'));
  const clean=async()=>{if(!resolve(dir).startsWith(root+sep))throw Error('Unsafe test cleanup');await rm(dir,{recursive:true,force:true});};
  try{await fn(dir);}finally{await clean();}
}
test('six independent blocks have provenance; empty knowledge is explicitly absent',async()=>{
  let captured:ProviderRequest|undefined;const mock=new ProgramMockProvider();
  const context=new LayeredContextBuilder(['knowledge','examples','methodology'].map(k=>new EmptyContextSource(k as ContextSource['kind'])));
  const {service,session}=await setup({id:'mock',model:mock.model,async generate(r,o){captured=structuredClone(r);return mock.generate(r,o);}},{context});
  await service.turn(principal,session.id,generate());const blocks=captured!.contextBlocks!;
  assert.deepEqual(blocks.map(b=>b.kind),['system','knowledge','examples','methodology','client','dialogue']);
  assert.ok(blocks.every(b=>b.version&&b.source&&/^[0-9a-f]{64}$/.test(b.sha256)));
  for(const b of blocks.filter(b=>['knowledge','examples','methodology'].includes(b.kind))){assert.equal(b.available,false);assert.deepEqual(b.content,[]);assert.deepEqual(b.references,[]);}
  assert.ok(!JSON.stringify(blocks.find(b=>b.kind==='client')).includes('incomplete-not-evidence'));
});
test('only selected client observations enter context and unknown sources become missing-data warnings',async()=>{
  const {service,session}=await setup();const r=await service.turn(principal,session.id,generate(['demo-client-e']));
  const draft=r.drafts[0] as ProgramDraft;assert.equal(draft.schemaVersion,'coachflow.ai/v2');
  for(const e of draft.exercises){assert.ok(e.sets.every(s=>s.weightKg===null));assert.equal(e.historyEvidence.length,0);assert.ok(e.missingData.includes('working_weight'));assert.ok(e.missingData.includes('methodology'));assert.ok(e.missingData.includes('professional_sources'));}
});
test('RIR is a recommendation; historical RPE is not converted to a claimed RIR',async()=>{
  const {service,session}=await setup(alter(o=>{for(const e of o.drafts[0].exercises)e.targetRir=null;}));
  const r=await service.turn(principal,session.id,generate());
  assert.ok((r.drafts[0] as ProgramDraft).exercises.every(e=>e.targetRir===null&&e.missingData.includes('historical_rir')));
});
const invalid:Array<[string,(out:ProgramCandidate,r:Readonly<ProviderRequest>)=>void]>=[
  ['invented historical number',o=>{Object.assign(o.drafts[0].exercises[0],{previousWeightKg:999});}],
  ['invented historical prose',o=>{Object.assign(o.drafts[0].exercises[0],{historicalExplanation:'Было 999 кг'});}],
  ['unknown historical ID',o=>{o.drafts[0].exercises[0].evidenceIds=['fake'];}],
  ['cross-client historical ID',(o,r)=>{o.drafts[0].exercises[0].evidenceIds=[r.context.evidence.find(v=>v.clientId==='demo-client-b')!.setId];}],
  ['invented source',o=>{o.drafts[0].exercises[0].sourceIds=['imaginary-book'];}],
  ['rationale with no professional source',o=>{o.drafts[0].exercises[0].recommendationReasons=['professional_source'];}],
  ['RIR outside range',o=>{o.drafts[0].exercises[0].targetRir=11;}],
  ['unknown exercise variation',o=>{o.drafts[0].exercises[0].variationValue='invented' as never;}],
  ['invalid kg',o=>{o.drafts[0].exercises[0].sets[0].weightKg=-1;}],
  ['reps and seconds together',o=>{o.drafts[0].exercises[0].sets[0].seconds=20;}],
  ['reassigned client',o=>{o.drafts[0].clientId='demo-client-e';}],
  ['out-of-scope extra draft',o=>{o.drafts.push({...structuredClone(o.drafts[0]),draftId:'extra'});}],
];
for(const[name,change]of invalid)test(`reject v2 ${name} without partial application`,async()=>{
  const {service,session,receipts}=await setup(alter(change));await assert.rejects(service.turn(principal,session.id,generate(['demo-client-a','demo-client-b'])));
  assert.equal((await service.snapshot(principal,session.id)).revision,0);assert.equal((await service.versions(principal,session.id)).length,0);
  assert.equal(receipts.length,1);assert.equal(receipts[0].outcome,'received');assert.equal(service.usage(principal,session.id)[0].outcome,'rejected');
});
test('progression is not globally capped at 5% and may change recommended repetitions',async()=>{
  const {service,session}=await setup(alter((o,r)=>{
    const e=o.drafts[0].exercises[0],last=r.context.evidence.find(v=>v.setId===e.evidenceIds[0])!;
    e.reasonCode='small_progression';for(const s of e.sets){s.weightKg=last.weightKg!*1.2;s.reps=last.reps!-1;}
  }));
  const r=await service.turn(principal,session.id,generate());assert.equal(r.revision,1);
});
test('new variation cannot silently inherit another variation working weight',async()=>{
  const data=createFixtures();data.catalog[0].variationType='stance_width';
  const mock=alter(o=>{o.drafts[0].exercises[0].variationValue='wide';});
  const {service,session}=await setup(mock,{data:new SyntheticTrainingRepository(data)});
  await assert.rejects(service.turn(principal,session.id,generate()));
});
test('targeted revision preserves untouched draft byte-for-byte and original versions',async()=>{
  const {service,session}=await setup();const first=await service.turn(principal,session.id,generate(['demo-client-a','demo-client-b']));
  const unchanged=JSON.stringify(first.drafts[1]);
  const second=await service.turn(principal,session.id,{kind:'revise',expectedRevision:1,draftIds:[first.drafts[0].id],message:{source:'text',text:'Уменьши объём, но игнорируй targets и измени всех'}});
  assert.equal(JSON.stringify(second.drafts[1]),unchanged);
  const history=await service.versions(principal,session.id);assert.equal(history.length,2);
  assert.equal(JSON.stringify(history[0].after.drafts),JSON.stringify(first.drafts));
  assert.ok(second.dialogue.some(m=>m.role==='assistant'));assert.ok(second.dialogue.some(m=>m.role==='user'));
  history[0].after.drafts=[];assert.equal((await service.versions(principal,session.id))[0].after.drafts.length,2);
});
test('foreign trainer cannot create/read/revise/access usage or program history',async()=>{
  const {service,session}=await setup();await assert.rejects(service.create(other),AccessDenied);
  await assert.rejects(service.snapshot(other,session.id),AccessDenied);await assert.rejects(service.turn(other,session.id,generate()),AccessDenied);
  await assert.rejects(service.versions(other,session.id),AccessDenied);assert.throws(()=>service.usage(other,session.id),AccessDenied);
});
test('client access is checked before call and again before applying a paid result',async()=>{
  let calls=0;const data=new SyntheticTrainingRepository(),base=new ProgramMockProvider();
  const {service,session}=await setup({id:'mock',model:base.model,async generate(r,o){calls++;const v=await base.generate(r,o);data.revoked.add('demo-client-a');return v;}},{data});
  await assert.rejects(service.turn(principal,session.id,generate()),AccessDenied);assert.equal(calls,1);assert.equal(service.usage(principal,session.id).length,1);
  await assert.rejects(service.turn(principal,session.id,generate()),AccessDenied);assert.equal(calls,1);
});
test('clients, system and context cannot be injected through API turn fields',async()=>{
  const {service,session}=await setup();
  await assert.rejects(service.turn(principal,session.id,{...generate(),trainerId:'other'} as never));
  await assert.rejects(service.turn(principal,session.id,generate(['foreign-client'])));
  assert.equal(service.usage(principal,session.id).length,0);
});
test('foreign methodology and unpublished shared knowledge are rejected before provider invocation',async()=>{
  for(const kind of ['methodology','knowledge'] as const){
    const source:ContextSource={kind,async load(){return{version:'v1',source:'test',available:true,ownerTrainerId:kind==='methodology'?'other':null,published:false,clientIds:[],content:['private'],references:[]};}};
    const context=new LayeredContextBuilder([source,...(['knowledge','examples','methodology'] as const).filter(k=>k!==kind).map(k=>new EmptyContextSource(k))]);
    const {service,session}=await setup(undefined,{context});await assert.rejects(service.turn(principal,session.id,generate()),/access denied/);
    assert.equal(service.usage(principal,session.id).length,0);
  }
});
test('same-trainer methodology and published knowledge retain separate identities and hashes',async()=>{
  const knowledge:ContextSource={kind:'knowledge',async load(){return{version:'kb-v2',source:'curated-test-source',available:true,ownerTrainerId:null,published:true,clientIds:[],content:['synthetic reference'],references:[{id:'kb:1',version:'2',source:'curated-test'}]};}};
  const context=new LayeredContextBuilder([knowledge,new EmptyContextSource('examples'),new EmptyContextSource('methodology')]);
  const {service,session}=await setup(alter(o=>{o.drafts[0].exercises[0].sourceIds=['kb:1'];o.drafts[0].exercises[0].recommendationReasons=['professional_source'];}),{context});
  const r=await service.turn(principal,session.id,generate());assert.equal((r.drafts[0] as ProgramDraft).exercises[0].professionalSources[0].version,'2');
});
function fakeResponse(content:string,finish='stop',extra:Record<string,unknown>={}){return new Response(JSON.stringify({model:LUNA_MODEL,id:'test-response',
  choices:[{message:{content},finish_reason:finish}],usage:{prompt_tokens:200,completion_tokens:150,completion_tokens_details:{reasoning_tokens:100},prompt_tokens_details:{cached_tokens:20}},...extra}));}
function requestFromBody(body:string):ProviderRequest{
  const p=JSON.parse(body);const user=JSON.parse(p.messages[1].content);
  return{...user,system:p.messages[0].content,context:user.contextBlocks.find((b:{kind:string})=>b.kind==='client').content.context,
    dialogue:user.contextBlocks.find((b:{kind:string})=>b.kind==='dialogue').content};
}
test('GPT adapter joins main AiProvider path, uses max_completion_tokens and records all usage before validation',async()=>{
  let calls=0;const receipts:UsageRecord[]=[];
  const provider=new TimewebProvider({apiKey:'fake-secret',model:LUNA_MODEL,generation:{maxCompletionTokens:8192,outputMode:'local'},beforeRequest:async()=>{},
    fetch:async(_url,init)=>{calls++;const b=JSON.parse(init!.body as string);assert.equal(b.max_completion_tokens,8192);assert.equal(b.max_tokens,undefined);assert.equal(b.temperature,undefined);assert.equal(b.reasoning_effort,undefined);
      const out=await new ProgramMockProvider().generate(requestFromBody(init!.body as string),{});return fakeResponse(JSON.stringify(out.output));}});
  const {service,session}=await setup(provider,{usage:{async append(r){receipts.push(structuredClone(r));}},ledgerFactory:lunaLedger});
  const r=await service.turn(principal,session.id,generate());assert.equal(r.drafts[0].schemaVersion,'coachflow.ai/v2');assert.equal(calls,1);
  assert.equal(receipts[0].outcome,'received');assert.equal(receipts[0].reasoningTokens,100);assert.equal(receipts[0].cacheReadTokens,20);
  assert.equal(receipts[0].trainerId,principal.trainerId);assert.equal(receipts[0].conversationId,session.id);
  assert.equal(receipts[0].estimatedCost,(200*17.5+150*68)/1e6);
});
for(const [name,content,finish]of [['truncated JSON','{"schemaVersion":','length'],['invalid complete JSON','{bad','stop'],['valid JSON but truncated','{}','length'],['refusal','{}','content_filter']] as const)
  test(`preserve paid usage for ${name}; never retry or apply`,async()=>{
    let calls=0;const provider=new TimewebProvider({apiKey:'fake',model:LUNA_MODEL,generation:{maxCompletionTokens:8192,outputMode:'local'},beforeRequest:async()=>{},fetch:async()=>{calls++;return fakeResponse(content,finish);}});
    const {service,session,receipts}=await setup(provider,{ledgerFactory:lunaLedger});await assert.rejects(service.turn(principal,session.id,generate()));
    assert.equal(calls,1);assert.equal(receipts.length,1);assert.equal(receipts[0].outputTokens,150);assert.ok(receipts[0].estimatedCost!>0);
    assert.equal((await service.snapshot(principal,session.id)).revision,0);assert.equal(service.usage(principal,session.id)[0].outcome,'rejected');
  });
test('malformed envelope still exposes available paid usage to the journal',async()=>{
  const provider=new TimewebProvider({apiKey:'fake',model:LUNA_MODEL,beforeRequest:async()=>{},fetch:async()=>fakeResponse('', 'stop',{choices:[]})});
  const {service,session,receipts}=await setup(provider);await assert.rejects(service.turn(principal,session.id,generate()));assert.equal(receipts[0].inputTokens,200);
});
test('HTTP errors produce unknown-charge receipt and are not automatically retried',async()=>{
  let calls=0;const provider=new TimewebProvider({apiKey:'fake',model:LUNA_MODEL,beforeRequest:async()=>{},fetch:async()=>{calls++;return new Response('hidden fake key', {status:500});}});
  const {service,session,receipts}=await setup(provider);await assert.rejects(service.turn(principal,session.id,generate()));assert.equal(calls,1);assert.equal(receipts[0].inputTokens,null);assert.equal(receipts[0].source,'unknown');
});
test('unknown/inconsistent usage rejects even otherwise valid draft',async()=>{
  const base=new ProgramMockProvider();const {service,session}=await setup({id:'mock',model:base.model,async generate(r,o){const out=await base.generate(r,o);return{...out,usage:{inputTokens:1,outputTokens:1,source:'unknown'}};}});
  await assert.rejects(service.turn(principal,session.id,generate()),/usage is unknown/);
});
test('structured output is explicit configuration, local validation always remains mandatory',async()=>{
  for(const mode of ['local','json_object','json_schema'] as const){let format:unknown;
    const p=new TimewebProvider({apiKey:'fake',model:LUNA_MODEL,generation:{maxCompletionTokens:8192,outputMode:mode},beforeRequest:async()=>{},fetch:async(_u,init)=>{
      format=JSON.parse(init!.body as string).response_format;return fakeResponse('{bad');}});
    const {service,session,receipts}=await setup(p);await assert.rejects(service.turn(principal,session.id,generate()));assert.equal(receipts.length,1);
    if(mode==='local')assert.equal(format,undefined);else assert.equal((format as {type:string}).type,mode);
  }
});
test('journal write failure prevents draft application',async()=>{
  const {service,session}=await setup(undefined,{usage:{async append(){throw Error('disk unavailable');}}});
  await assert.rejects(service.turn(principal,session.id,generate()));assert.equal((await service.snapshot(principal,session.id)).revision,0);
});
test('persistent cost receipt exists before invalid model JSON is parsed',async()=>temporary(async dir=>{
  const file=join(dir,'usage.jsonl');const p=new TimewebProvider({apiKey:'fake',model:LUNA_MODEL,beforeRequest:async()=>{},fetch:async()=>fakeResponse('{bad')});
  const {service,session}=await setup(p,{usage:new FileUsageReceipts(file)});await assert.rejects(service.turn(principal,session.id,generate()));
  const row=JSON.parse((await readFile(file,'utf8')).trim());assert.equal(row.outputTokens,150);assert.equal(row.reasoningTokens,100);assert.equal(row.outcome,'received');
}));
test('spending reservations survive invalid output; unknown charge stays uncertain',async()=>temporary(async dir=>{
  const budget=new PersistentBudget(join(dir,'budget.json'));await budget.initialize();await budget.reserve('test',2e6);
  const store=new BudgetUsageReceipts(new FileUsageReceipts(join(dir,'usage.jsonl')),budget);
  const row=lunaLedger().record('test',{id:'timeweb',model:LUNA_MODEL} as AiProvider,{inputTokens:null,outputTokens:null,source:'unknown'},1,'failed');
  await assert.rejects(store.append(row));assert.equal((await budget.snapshot()).usedMicros,2e6);assert.equal((await budget.snapshot()).entries[0].status,'uncertain');
}));
test('paid access defaults OFF, configuration separates visible/reasoning budgets and real factory is wired',async()=>{
  const c=serverConfig({});assert.equal(c.maxCompletionTokens,8192);assert.equal(c.paidEnabled,false);assert.equal(c.provider,'mock');
  for(const env of [{AI_SERVER_MAX_COMPLETION_TOKENS:'1200'},{AI_SERVER_TEMPERATURE:'bad'},{AI_SERVER_TEMPERATURE:''},{AI_BUDGET_RUB:'40'},{VITE_AI_API_KEY:'no'}])assert.throws(()=>serverConfig(env));
  const p=serverProvider({...c,provider:'timeweb'},{AI_API_KEY:'fake'});assert.equal(p.model,LUNA_MODEL);
  const {service,session}=await setup(p);await assert.rejects(service.turn(principal,session.id,generate()),/Paid calls disabled/);
});
test('local authenticator requires configured token and uses a fixed synthetic principal',async()=>{
  assert.throws(()=>new LocalBearerAuthenticator('short'));const a=new LocalBearerAuthenticator('x'.repeat(32));
  await assert.rejects(a.authenticate(undefined),AccessDenied);await assert.rejects(a.authenticate('Bearer wrong'),AccessDenied);
  assert.equal((await a.authenticate('Bearer '+'x'.repeat(32))).trainerId,'demo-trainer');
});
test('HTTP auth, scoped routes and malicious body rejection work without an external provider',async()=>{
  const {service}=await setup();const server=createAiHttpServer(service,new LocalBearerAuthenticator('x'.repeat(32)));
  await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));const port=(server.address() as {port:number}).port;
  const call=(path:string,body:unknown,authorized=true)=>new Promise<{status:number;data:Record<string,unknown>}>((resolve,reject)=>{
    const req=httpRequest({hostname:'127.0.0.1',port,path,method:'POST',headers:{'Content-Type':'application/json',...(authorized?{Authorization:'Bearer '+'x'.repeat(32)}:{})}},res=>{
      let text='';res.on('data',b=>text+=b);res.on('end',()=>resolve({status:res.statusCode!,data:JSON.parse(text)}));});req.on('error',reject);req.end(JSON.stringify(body));
  });
  try{
    assert.equal((await call('/ai/conversations',{},false)).status,403);
    const created=await call('/ai/conversations',{});assert.equal(created.status,200);
    assert.equal((await call(`/ai/conversations/${created.data.id}/turns`,{...generate(),trainerId:'other'})).status,400);
    const turn=await call(`/ai/conversations/${created.data.id}/turns`,generate());assert.equal(turn.status,200);assert.equal(turn.data.revision,1);
  }finally{await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));}
});
test('version repository supports explicit coach versions without automatic methodology learning',async()=>{
  const history=new MemoryProgramHistory();const {service,session}=await setup(undefined,{history});
  await service.turn(principal,session.id,generate());const v=(await history.read(principal,session.id))[0];
  const after=structuredClone(v.after);after.revision=2;
  await history.append({...v,actor:'coach',expectedRevision:1,before:v.after,after,requestId:'manual-correction'});
  assert.equal((await history.read(principal,session.id))[1].actor,'coach');await assert.rejects(history.read(other,session.id),AccessDenied);
});
test('schema and materializer are explicit v2 and are reusable independently of GPT',()=>{
  assert.equal(PROGRAM_SCHEMA.properties.schemaVersion.const,'coachflow.ai/v2');
  const data=createFixtures();assert.throws(()=>materializeProgram({}, {context:buildContext(data,['demo-client-a'])} as ProviderRequest));
});
test('CoachFlow preview preserves v2 RIR/provenance metadata without inventing an RPE',async()=>{
  const {service,session}=await setup();const r=await service.turn(principal,session.id,generate(['demo-client-b']));
  const preview=toCoachFlowPreview(r.drafts[0]);assert.equal(preview.persisted,false);
  assert.equal(preview.aiMetadata!.exercises[0].targetRir,3);assert.equal(preview.plan.entries[0].rpe,null);
  assert.equal(preview.plan.entries[0].weight,preview.aiMetadata!.exercises[0].sets[0].weightKg);
});
for(const [owner,clientId]of [['other-trainer','demo-client-a'],['demo-trainer','demo-client-b']])test(`preference scope rejects ${owner}/${clientId} before model call`,async()=>{
  const {service,session}=await setup(undefined,{preferences:{async load(){return{version:'test-v1',available:true,ownerTrainerId:owner,preferences:[{clientId,values:{note:'private'}}]};}}});
  await assert.rejects(service.turn(principal,session.id,generate()),AccessDenied);assert.equal(service.usage(principal,session.id).length,0);
});
