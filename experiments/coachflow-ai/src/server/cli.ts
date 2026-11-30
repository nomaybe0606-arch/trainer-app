import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { createFixtures } from '../fixtures.ts';
import { buildContext } from '../context.ts';
import type { ProviderRequest } from '../contracts.ts';
import { sha256 } from '../timeweb/scenarios.ts';
import { structuredChatRequest } from '../timeweb/adapter.ts';
import { PersistentBudget } from '../timeweb/budget.ts';
import { ProviderFailure } from '../providerFailure.ts';
import { LayeredContextBuilder,SERVER_SYSTEM } from './context.ts';
import { PROGRAM_SCHEMA,materializeProgram } from './program.ts';
import { LocalBearerAuthenticator,ProgramMockProvider,SecureAssistantService } from './service.ts';
import { SyntheticTrainingRepository } from './ports.ts';
import { BudgetUsageReceipts,FileUsageReceipts,LUNA_MODEL,SHARED_BUDGET,lunaLedger,serverConfig,serverProvider } from './runtime.ts';
import { createAiHttpServer } from './http.ts';
import { EXPLAINED_SCHEMA, EXPLAINED_SYSTEM, createExplainedFixtures } from './programV3.ts';
import { prepareComparisonV3, V3_OUTPUT } from './comparisonV3.ts';
import { renderProgram } from './readableProgram.ts';
import { toCoachFlowPreview } from '../coachflowBridge.ts';
import { prepareComplexComparison } from './complexComparison.ts';

export const STAGE3_OUTPUT=fileURLToPath(new URL('../../../../output/coachflow-ai-stage3/',import.meta.url));
export async function prepareControl(env:Readonly<Record<string,string|undefined>>=process.env,
  options:{outputDirectory?:string;date?:string}={}){
  const c=serverConfig(env),data=createFixtures();
  const request:ProviderRequest={requestId:'control-luna-structured-v2',system:SERVER_SYSTEM,kind:'generate',dialogue:[],
    message:{source:'text',text:'Составь одну следующую тренировку вымышленному клиенту. Учитывай историю, варианты и недостающие данные. Верни только JSON v2.'},
    targets:[{draftId:'draft-control-v2',clientId:'demo-client-a',date:options.date??'2026-11-28',current:null}],
    context:buildContext(data,['demo-client-a']),responseContract:structuredClone(PROGRAM_SCHEMA)};
  request.contextBlocks=await new LayeredContextBuilder().build({trainerId:'demo-trainer',clientIds:['demo-client-a']},request);
  const generation={maxCompletionTokens:c.maxCompletionTokens,outputMode:c.outputMode,temperature:c.temperature,reasoningEffort:c.reasoningEffort};
  const body=structuredChatRequest(request,LUNA_MODEL,generation),bytes=Buffer.byteLength(JSON.stringify(body.messages),'utf8');
  let budgetState:unknown;
  try{const s=await new PersistentBudget(SHARED_BUDGET,c.budgetRub).snapshot();budgetState={reservedRub:s.usedMicros/1e6,ceilingRub:s.ceilingMicros/1e6,hasUncertain:s.entries.some(e=>e.status!=='completed')};}
  catch{budgetState={available:false,note:'Shared journal missing or locked; never automatically initialized/reset by preparation'};}
  const plan={version:'coachflow-control/v3',model:LUNA_MODEL,syntheticOnly:true,request,generation,
    requestReserveRub:c.requestReserveRub,budgetRub:c.budgetRub,budgetState,reasoningHeadroom:c.reasoningHeadroom,visibleAnswerBudget:c.visibleAnswerBudget,
    structuredOutputSupport:'Luna-specific json_schema support unverified; local validation always mandatory; no automatic format fallback/retry',
    forecast:{inputTokensEstimate:Math.ceil(bytes/4),inputUtf8Bytes:bytes,
      estimatedRub:(Math.ceil(bytes/4)*17.5+c.maxCompletionTokens*68)/1e6,
      byteSensitivityRub:((bytes+64)*17.5+c.maxCompletionTokens*68)/1e6,
      guaranteedMaximumRub:null,note:'Forecast only, not a certified tokenizer bound. Local reservation plus owner-confirmed Gateway limit; uncertain prior charges block execution.'}};
  const approvalHash=sha256(JSON.stringify(plan));
  const outputDirectory=options.outputDirectory??STAGE3_OUTPUT;
  await mkdir(outputDirectory,{recursive:true});await writeFile(resolve(outputDirectory,'control-plan.json'),JSON.stringify({...plan,approvalHash},null,2)+'\n');
  console.log(JSON.stringify({prepared:true,paidCalls:0,model:plan.model,outputTokens:c.maxCompletionTokens,forecast:plan.forecast,budgetState,approvalHash},null,2));
  return{...plan,approvalHash};
}
async function executeControl(ownerHash:string|undefined){
  const stored=JSON.parse(await readFile(resolve(STAGE3_OUTPUT,'control-plan.json'),'utf8')) as Awaited<ReturnType<typeof prepareControl>>;
  const {approvalHash,...plan}=stored;
  if(!ownerHash||ownerHash!==approvalHash||sha256(JSON.stringify(plan))!==approvalHash)throw Error('Prepared control plan approval missing');
  const c=serverConfig(process.env);
  if(!c.paidEnabled)throw Error('Paid requests disabled');
  const generation={maxCompletionTokens:c.maxCompletionTokens,outputMode:c.outputMode,temperature:c.temperature,reasoningEffort:c.reasoningEffort};
  if(JSON.stringify(JSON.parse(JSON.stringify(generation)))!==JSON.stringify(stored.generation)||c.requestReserveRub!==stored.requestReserveRub||c.budgetRub!==stored.budgetRub)throw Error('Generation settings changed; prepare/review again');
  const budget=new PersistentBudget(SHARED_BUDGET,c.budgetRub),ledger=lunaLedger();
  const receipts=new BudgetUsageReceipts(new FileUsageReceipts(resolve(STAGE3_OUTPUT,'usage.jsonl')),budget,c.maxCompletionTokens);
  // A plan hash is also a no-replay request identity across process restarts.
  const request={...stored.request,requestId:`control:${approvalHash}`};
  const provider=serverProvider({...c,provider:'timeweb'},process.env);
  let recorded=false;
  try{
    const result=await provider.generate(request,{});
    const receipt=ledger.record(request.requestId,provider,result.usage,result.elapsedMs??0,'received');recorded=true;
    await receipts.append({...receipt,trainerId:'demo-trainer',conversationId:'control-local-only'});
    if(result.model!==LUNA_MODEL||result.finishReason!=='stop'||result.usage.source!=='provider'||result.usage.outputTokens!>c.maxCompletionTokens)throw Error('Incomplete or inconsistent provider result');
    const parsed=typeof result.output==='string'?JSON.parse(result.output):result.output;
    const drafts=materializeProgram(parsed,request);
    ledger.finalize(request.requestId,'accepted');
    await writeFile(resolve(STAGE3_OUTPUT,'control-result.json'),JSON.stringify({persisted:false,requiresCoachReview:true,drafts,usage:ledger.list()},null,2)+'\n');
    console.log('Validated synthetic preview saved; no workout persisted. No retries.');
  }catch(e){
    if(!recorded){const usage=e instanceof ProviderFailure&&e.usage?e.usage:{inputTokens:null,outputTokens:null,source:'unknown' as const};
      const receipt=ledger.record(request.requestId,provider,usage,0,'failed');await receipts.append({...receipt,trainerId:'demo-trainer',conversationId:'control-local-only'});
    }else ledger.finalize(request.requestId,'rejected');
    await writeFile(resolve(STAGE3_OUTPUT,'control-failure.json'),JSON.stringify({applied:false,retried:false,usage:ledger.list()},null,2)+'\n');throw e;
  }
}
async function main(){
  const command=process.argv[2]??'prepare-control';
  if(command==='prepare-control')await prepareControl();
  else if(command==='prepare-v3-complex'){
    const plan=await prepareComplexComparison();console.log(JSON.stringify({paidCalls:0,executionAuthorized:false,
      approvalHash:plan.approvalHash,variants:plan.variants.map(v=>({variant:v.variant,forecastRub:v.forecastRub}))}));
  }
  else if(command==='prepare-v3-comparison'){
    const plan=await prepareComparisonV3();
    console.log(JSON.stringify({paidCalls:0,executionAuthorized:false,approvalHash:plan.approvalHash,
      variants:plan.variants.map(v=>({variant:v.variant,inputBytes:v.inputBytes,estimatedRub:v.estimatedRub})),requiredReservesRub:4}));
  }else if(command==='v3-demo'){
    const data=createExplainedFixtures(),mock=new ProgramMockProvider('v3');let modelOutput:unknown;
    const provider={id:mock.id,model:mock.model,async generate(request:Readonly<ProviderRequest>,options:{signal?:AbortSignal}){
      const result=await mock.generate(request,options);modelOutput=structuredClone(result.output);return result;
    }};
    const service=new SecureAssistantService({data:new SyntheticTrainingRepository(data),provider,contractVersion:'v3'});
    const p={trainerId:'demo-trainer',subject:'offline-demo'},s=await service.create(p);
    const r=await service.turn(p,s.id,{kind:'generate',expectedRevision:0,targets:[{clientId:'demo-client-a',date:'2026-11-30'}],message:{source:'text',text:'Составь тренировку с объяснениями'}});
    await mkdir(V3_OUTPUT,{recursive:true});
    await writeFile(resolve(V3_OUTPUT,'mock-draft.json'),JSON.stringify({mock:true,paidCalls:0,...r},null,2)+'\n');
    await writeFile(resolve(V3_OUTPUT,'mock-model-response.json'),JSON.stringify(modelOutput,null,2)+'\n');
    await writeFile(resolve(V3_OUTPUT,'mock-preview.json'),JSON.stringify(toCoachFlowPreview(r.drafts[0]),null,2)+'\n');
    await writeFile(resolve(V3_OUTPUT,'mock-readable.txt'),'MOCK: синтетический тестовый адаптер, не ответ Luna.\n\n'+renderProgram(r.drafts[0],buildContext(data,['demo-client-a'])));
    await writeFile(resolve(V3_OUTPUT,'response-schema.json'),JSON.stringify(EXPLAINED_SCHEMA,null,2)+'\n');
    await writeFile(resolve(V3_OUTPUT,'system-prompt.txt'),EXPLAINED_SYSTEM);
    console.log(JSON.stringify({mock:true,paidCalls:0,contract:r.drafts[0].schemaVersion,drafts:r.drafts.length,output:V3_OUTPUT}));
  }
  else if(command==='prepare-knowledge-control')await prepareControl(process.env,{
    outputDirectory:fileURLToPath(new URL('../../../../output/coachflow-ai-knowledge-v1/',import.meta.url)),date:'2026-11-30'});
  else if(command==='control'){
    if(!process.argv.includes('--execute'))throw Error('Explicit execution required');
    await executeControl(process.argv.find(a=>a.startsWith('--approved-plan='))?.slice('--approved-plan='.length));
  }else if(command==='mock-demo'){
    const service=new SecureAssistantService({data:new SyntheticTrainingRepository(),provider:new ProgramMockProvider()});
    const p={trainerId:'demo-trainer',subject:'local-cli'},s=await service.create(p);
    const r=await service.turn(p,s.id,{kind:'generate',expectedRevision:0,targets:[{clientId:'demo-client-a',date:'2026-11-28'}],message:{source:'text',text:'Составь тренировку'}});
    console.log(JSON.stringify({schema:r.drafts[0].schemaVersion,conversations:1,drafts:r.drafts.length,versions:(await service.versions(p,s.id)).length,externalCalls:0}));
  }else if(command==='serve'||command==='serve-v3'){
    const c=serverConfig(process.env),auth=new LocalBearerAuthenticator(process.env.AI_LOCAL_ACCESS_TOKEN??'');
    const journal=new FileUsageReceipts(resolve(STAGE3_OUTPUT,'usage.jsonl'));
    const service=new SecureAssistantService({data:new SyntheticTrainingRepository(command==='serve-v3'?createExplainedFixtures():createFixtures()),
      contractVersion:command==='serve-v3'?'v3':'v2',provider:serverProvider(c,process.env),ledgerFactory:lunaLedger,
      usage:c.provider==='timeweb'?new BudgetUsageReceipts(journal,new PersistentBudget(SHARED_BUDGET,c.budgetRub),c.maxCompletionTokens):journal});
    const port=Number(process.env.AI_SERVER_PORT??8788);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port');
    const server=createAiHttpServer(service,auth);server.listen(port,'127.0.0.1',()=>console.log(`Synthetic AI server on 127.0.0.1:${port}; provider=${c.provider}; paid=${c.paidEnabled}`));
  }else throw Error('Unknown server command');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)main().catch(()=>{
  console.error('AI server/control rejected. Check configuration, prepared plan and local usage journal. No raw provider errors or secrets printed.');process.exitCode=1;
});
