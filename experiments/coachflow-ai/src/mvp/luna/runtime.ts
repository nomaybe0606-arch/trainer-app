import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {mkdir,readFile,writeFile,appendFile,open,unlink} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {AiProvider,ProviderRequest,ProviderResult,UsageRecord} from '../../contracts.ts';
import {TimewebProvider,redactSecret,structuredChatRequest,streamingChatRequest} from '../../timeweb/adapter.ts';
import type {AdapterOptions} from '../../timeweb/adapter.ts';
import {PersistentBudget} from '../../timeweb/budget.ts';
import {lunaLedger,LUNA_MODEL} from '../../server/runtime.ts';
import {ProviderFailure} from '../../providerFailure.ts';
import {COMMAND_SCHEMA,COMMAND_SYSTEM,COMMAND_REVISION,FIELD_COMMAND_SYSTEM} from './command.ts';
import {COMPACT_SCHEMA,COMPACT_SYSTEM} from '../../server/compactProgram.ts';
import type {LunaStorage} from './storage.ts';
import {partialAnswer} from '../../timeweb/stream.ts';
const root=existsSync(resolve(process.cwd(),'experiments/coachflow-ai/src'))?process.cwd():fileURLToPath(new URL('../../../../../',import.meta.url));
export const LUNA_MVP_DIRECTORY=resolve(root,'output/coachflow-ai-luna-mvp');
// Canonical text hashes survive Git's Windows CRLF / Linux LF checkout normalization.
export function stableJson(value:unknown):string{return JSON.stringify(value,(_key,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);}
export const hash=(value:unknown)=>createHash('sha256').update((typeof value==='string'?value:stableJson(value)).replace(/\r\n/g,'\n')).digest('hex');
export function deploymentConfigHash(text:string){const {name,version,...execution}=JSON.parse(text);void name;void version;return hash(execution);}
export const LUNA_TEST_POLICY={version:'luna-manual-beta/v4',executionTarget:'authenticated-pseudonymized-closed-beta',model:LUNA_MODEL,budgetRub:100,requestReserveRub:2,maxRequests:75,
 plannerMaxCompletionTokens:3072,workoutMaxCompletionTokens:8192,outputMode:'local' as const,maximumInputUtf8Bytes:200000,timeoutMs:180000,
 rates:{currency:'RUB',inputPerMillion:17.5,outputPerMillion:68},automaticRetries:0,syntheticOnly:false,pseudonymizationRequired:true,creditsAreTestOnly:true};
export function manualProposal(){
 const paths=['mvp/service.ts','mvp/luna/command.ts','mvp/luna/runtime.ts','mvp/http.ts','mvp/dev.ts','mvp/store.ts','mvp/credits.ts','mvp/errors.ts','assistant.ts','accounting.ts','context.ts','contracts.ts','fixtures.ts','validation.ts','server/runtime.ts','server/service.ts','server/ports.ts','coachflowBridge.ts','server/programV3.ts','server/program.ts','server/compactProgram.ts','server/prescriptionReview.ts','server/context.ts','server/knowledge.ts','server/complexComparison.ts','timeweb/adapter.ts','timeweb/budget.ts'];
 paths.push('mvp/luna/storage.ts','beta/access.ts','beta/storage.ts','beta/server.ts','beta/records.ts','beta/relational.ts','beta/domain.ts','beta/tools.ts','beta/privacy.ts','beta/dates.ts','beta/scope.ts','beta/speech.ts','beta/clientNames.ts','beta/requestContext.ts','beta/contextPlan.ts','timeweb/stream.ts','mvp/streamResponse.ts');
 const files=paths.map(p=>({path:'experiments/coachflow-ai/src/'+p,sha256:hash(readFileSync(resolve(root,'experiments/coachflow-ai/src',p),'utf8'))}));
 const deploymentFiles=['api/coachflow-ai.ts','api/tsconfig.json','vercel.json','src/lib/aiTransport.ts','src/lib/updateSafety.ts','src/lib/clientCreation.ts','src/lib/workoutPlanPayload.ts','src/lib/workoutEditSession.ts','src/lib/localCalendarDate.ts','src/lib/exerciseMeasurements.ts','src/lib/clientMeasurementSummary.ts'].map(path=>({path,sha256:path==='vercel.json'?deploymentConfigHash(readFileSync(resolve(root,path),'utf8')):hash(readFileSync(resolve(root,path),'utf8'))}));
 const walk=(p:string):string[]=>readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(resolve(p,e.name)):[resolve(p,e.name)]);
 const library=walk(resolve(root,'experiments/coachflow-ai/knowledge')).sort().map(path=>({path:path.slice(root.length).replace(/\\/g,'/'),sha256:hash(readFileSync(path,'utf8'))}));
  const content={policy:LUNA_TEST_POLICY,commandRevision:COMMAND_REVISION,commandPromptSha256:hash(COMMAND_SYSTEM),fieldCommandPromptSha256:hash(FIELD_COMMAND_SYSTEM),commandSchemaSha256:hash(COMMAND_SCHEMA),workoutPromptSha256:hash(COMPACT_SYSTEM),workoutSchemaSha256:hash(COMPACT_SCHEMA),files,deploymentFiles,library,
  catalogSeedSha256:hash(readFileSync(resolve(root,'supabase/migrations/20260729120000_expand_standard_exercise_library_to_200.sql'),'utf8')),
  note:'Proposal only. No paid authorization. Reserves are retained allocations, not a guaranteed API invoice ceiling; cache discounts ignored, reasoning included in output.'};
 return{...content,planHash:hash(content)};
}
export async function prepareManualProposal(directory=LUNA_MVP_DIRECTORY){await mkdir(directory,{recursive:true});const proposal=manualProposal(),path=resolve(directory,'manual-proposal.json');if(existsSync(path)){const prior=JSON.parse(await readFile(path,'utf8'));if(prior.planHash!==proposal.planHash){const archive=resolve(directory,'manual-proposal-'+prior.planHash+'.json');if(!existsSync(archive))await writeFile(archive,JSON.stringify(prior,null,2)+'\n',{flag:'wx'});}}await writeFile(path,JSON.stringify(proposal,null,2)+'\n');return proposal;}
/** Must only be run after the owner approves this exact plan and budget. Never called by the HTTP/UI server. */
export async function activateManualBudget(approvedHash:string,env:Readonly<Record<string,string|undefined>>,directory=LUNA_MVP_DIRECTORY){
 if(resolve(directory)===resolve(LUNA_MVP_DIRECTORY))throw Error('The new plan targets closed beta. Activate only approved durable beta state; no second local financial pool.');
 const proposal=manualProposal(),saved=JSON.parse(await readFile(resolve(directory,'manual-proposal.json'),'utf8'));
 if(env.LOCAL_AI_ENABLE_PAID!=='true'||env.LOCAL_AI_APPROVED_PLAN_SHA256!==approvedHash||proposal.planHash!==approvedHash||saved.planHash!==approvedHash)throw Error('Explicit owner budget approval and current plan hash required');
 const ledger=resolve(directory,'manual-budget-ledger.json'),authorization=resolve(directory,'authorization.json');
 if(existsSync(ledger)||existsSync(authorization))throw Error('Manual experiment already initialized; no reset/overwrite allowed');
 const guard=await open(resolve(directory,'activation.lock'),'wx');
 try{if(existsSync(ledger)||existsSync(authorization))throw Error('Existing manual budget must be preserved');
  const budget=new PersistentBudget(ledger,LUNA_TEST_POLICY.budgetRub,100);await budget.initialize();
  const f=await open(authorization,'wx');try{await f.writeFile(JSON.stringify({version:1,planHash:approvedHash,ownerApproved:true,at:new Date().toISOString(),policy:LUNA_TEST_POLICY},null,2));}finally{await f.close();}
 }finally{await guard.close();await unlink(resolve(directory,'activation.lock'));}
 return{planHash:approvedHash,budgetRub:LUNA_TEST_POLICY.budgetRub,activated:true,paidCalls:0};
}
export interface LunaReceipt extends UsageRecord {userRequestId?:string;stage:'interpret'|'workout';operation:string;validation:'pending'|'accepted'|'rejected'|'failed';testCredits:number;finishReason:string|null;diagnosticId:string;financialKnown:boolean;streamTiming?:import('../../contracts.ts').StreamTiming}
export class LunaLocked extends Error {constructor(message='Luna заблокирована: требуется отдельное согласование бюджета и его серверная активация.'){super(message);this.name='LunaLocked';}}
export class MvpLunaRuntime implements AiProvider {
 readonly id='timeweb' as const;readonly model=LUNA_MODEL;readonly directory:string;
 #env:Readonly<Record<string,string|undefined>>;#key:string;#transport?:typeof fetch;#receipts=new Map<string,LunaReceipt>();#blocked=false;#storage?:LunaStorage;#userRequestId?:string;#rootRequestId?:string;
 private readonly prepare?: (request:ProviderRequest)=>{request:ProviderRequest;restore:(output:unknown)=>unknown};
 constructor(env:Readonly<Record<string,string|undefined>>={},options:{directory?:string;fetch?:typeof fetch;storage?:LunaStorage;operationId?:string;prepare?:(request:ProviderRequest)=>{request:ProviderRequest;restore:(output:unknown)=>unknown}}={}){
  if(Object.entries(env).some(([k,v])=>v&&/^(VITE_|PUBLIC_|NEXT_PUBLIC_).*(AI|TIMEWEB).*(KEY|TOKEN|SECRET)/.test(k)))throw Error('Public AI secrets forbidden');
  this.#env={...env};this.#key=env.AI_API_KEY??'';this.#transport=options.fetch;this.#storage=options.storage;this.#rootRequestId=options.operationId;this.prepare=options.prepare;this.directory=options.directory??LUNA_MVP_DIRECTORY;
 }
 setUserRequest(id?:string){this.#userRequestId=this.#rootRequestId??id;}
 private safe(value:unknown):string{if(!this.#key)return JSON.stringify(value,null,2);let sanitized=value,encoded=this.#key;for(let i=0;i<4;i++){sanitized=redactSecret(sanitized,encoded);encoded=JSON.stringify(encoded).slice(1,-1);}return JSON.stringify(sanitized,null,2);}
 private async save(name:string,value:unknown){if(this.#storage){await this.#storage.save(name,JSON.parse(this.safe(value)));return;}const path=resolve(this.directory,name);await mkdir(dirname(path),{recursive:true});await writeFile(path,this.safe(value)+'\n',{mode:0o600});}
 private async receipt(r:LunaReceipt,artifacts:Record<string,unknown>={},options:{defer?:boolean;settle?:string}={}){const originalId=r.requestId;artifacts=JSON.parse(this.safe(artifacts));r=JSON.parse(this.safe(r)) as LunaReceipt;this.#receipts.set(originalId,structuredClone(r));if(options.settle&&this.#storage?.settle){await this.#storage.settle(options.settle,r,{...artifacts,['requests/'+r.diagnosticId+'/receipt.json']:r});return;}if(options.defer&&this.#storage?.deferBatch){await this.#storage.deferBatch({...artifacts,['requests/'+r.diagnosticId+'/receipt.json']:r},r);return;}if(this.#storage?.batch){await this.#storage.batch({...artifacts,['requests/'+r.diagnosticId+'/receipt.json']:r},r);return;}for(const [k,v]of Object.entries(artifacts))await this.save(k,v);if(this.#storage)await this.#storage.append(r);else{await mkdir(this.directory,{recursive:true});await appendFile(resolve(this.directory,'diagnostics.jsonl'),JSON.stringify(r)+'\n',{mode:0o600});}await this.save('requests/'+r.diagnosticId+'/receipt.json',r);}
 async status(){
  let approved=false,reason='Бюджет реального теста ещё не согласован и не активирован.',budget:{ceilingRub:number;heldRub:number;calls:number;blocked:boolean}|null=null;
  const proposal=manualProposal();
  const financialHash=this.#env.LOCAL_AI_APPROVED_PLAN_SHA256,executionHash=this.#env.LOCAL_AI_APPROVED_EXECUTION_SHA256;
  const executionApproved=executionHash?!!this.#storage&&executionHash===proposal.planHash:financialHash===proposal.planHash;
  try{if(this.#env.LOCAL_AI_ENABLE_PAID==='true'&&financialHash&&executionApproved){
   const auth=this.#storage?await this.#storage.authorization():JSON.parse(await readFile(resolve(this.directory,'authorization.json'),'utf8'));
   if(auth?.ownerApproved===true&&auth.planHash===financialHash&&hash(auth.policy)===hash(LUNA_TEST_POLICY)){
    const snapshot=await(this.#storage??new PersistentBudget(resolve(this.directory,'manual-budget-ledger.json'),LUNA_TEST_POLICY.budgetRub,100)).snapshot();
    if(snapshot.ceilingMicros!==LUNA_TEST_POLICY.budgetRub*1e6)throw Error('Unexpected manual ceiling');
    const calls=snapshot.entries.filter(e=>!e.id.endsWith(':overage')).length,blocked=snapshot.entries.some(e=>e.status!=='completed'&&!(e.status==='reserved'&&(e as {active?:boolean}).active===true))||calls>=LUNA_TEST_POLICY.maxRequests||snapshot.usedMicros+LUNA_TEST_POLICY.requestReserveRub*1e6>snapshot.ceilingMicros;
    budget={ceilingRub:snapshot.ceilingMicros/1e6,heldRub:snapshot.usedMicros/1e6,calls,blocked};approved=!blocked&&!this.#blocked;reason=approved?'Отдельный ручной бюджет активирован.':'Достигнут лимит или есть неопределённость расходов. Новые вызовы остановлены.';
   }
  }}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')reason='Финансовый журнал или план требуют проверки. Вызовы остановлены.';}
  const keyConfigured=!!this.#key.trim()&&!/[\r\n]/.test(this.#key);
  return{keyConfigured,ready:approved&&keyConfigured,approved,reason:!keyConfigured?'Серверный ключ Timeweb не настроен.':reason,planHash:proposal.planHash,policy:LUNA_TEST_POLICY,budget};
 }
 async assertReady(){const s=await this.status();if(!s.ready)throw new LunaLocked(s.reason);}
 async assertCapacity(requests:number){const s=await this.status();if(!s.ready||!s.budget||s.budget.calls+requests>LUNA_TEST_POLICY.maxRequests||s.budget.heldRub+requests*LUNA_TEST_POLICY.requestReserveRub>LUNA_TEST_POLICY.budgetRub)throw new LunaLocked('Luna: оставшегося ручного бюджета недостаточно для всей операции. Новых вызовов не выполнено.');}
 get financialBlocked(){return this.#blocked;}
 getReceipt(requestId:string){const r=this.#receipts.get(requestId);return r?structuredClone(r):undefined;}
 async diagnostics(){
  const latest=new Map<string,LunaReceipt>();try{if(this.#storage)for(const r of await this.#storage.receipts())latest.set(r.requestId,r);else for(const line of (await readFile(resolve(this.directory,'diagnostics.jsonl'),'utf8')).split(/\r?\n/).filter(Boolean)){const r=JSON.parse(line) as LunaReceipt;latest.set(r.requestId,r);}}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  for(const [id,r]of this.#receipts)latest.set(id,r);
  return [...latest.values()].map(r=>({userRequestId:r.userRequestId??r.requestId,requestId:r.requestId,diagnosticId:r.diagnosticId,operation:r.operation,stage:r.stage,model:r.model,inputTokens:r.inputTokens,outputTokens:r.outputTokens,reasoningTokens:r.reasoningTokens??null,cacheReadTokens:r.cacheReadTokens??null,cacheWriteTokens:r.cacheWriteTokens??null,estimatedRub:r.estimatedCost,elapsedMs:r.elapsedMs,validation:r.validation,testCredits:r.testCredits,finishReason:r.finishReason,financialKnown:r.financialKnown,streamTiming:r.streamTiming??null}));
 }
 async requestTotals(){const rows=await this.diagnostics(),groups=new Map<string,typeof rows>();for(const r of rows)groups.set(r.userRequestId,[...(groups.get(r.userRequestId)??[]),r]);return [...groups].map(([userRequestId,entries])=>{const cost=(stage:string)=>entries.filter(r=>r.stage===stage).reduce((s,r)=>s+(r.estimatedRub??0),0),known=entries.every(r=>r.financialKnown&&r.estimatedRub!==null);return{userRequestId,interpretationRub:cost('interpret'),generationRub:cost('workout'),knownSubtotalRub:entries.reduce((s,r)=>s+(r.estimatedRub??0),0),totalRub:known?cost('interpret')+cost('workout'):null,financialKnown:known,calls:entries.length,testCredits:entries.reduce((s,r)=>s+r.testCredits,0)};});}
 async validate(requestId:string,accepted:boolean,error?:unknown,operation?:string){const r=this.#receipts.get(requestId);if(!r)return;await this.receipt({...r,validation:accepted?'accepted':'rejected',...(operation?{operation}:{})},{['requests/'+r.diagnosticId+'/validation.json']:{accepted,operation:operation??r.operation,error:error instanceof Error?{name:error.name,message:error.message}:error??null,automaticRepair:false,retries:0}},{defer:true});}
 async credits(requestId:string,amount:number){const r=this.#receipts.get(requestId)??(await this.#storage?.receipts())?.slice().reverse().find(r=>r.requestId===requestId);if(r&&r.testCredits!==amount)await this.receipt({...r,testCredits:amount},{},{defer:true});}
 async executionFailed(requestId:string,error:unknown){const r=this.#receipts.get(requestId);if(!r)return;await this.receipt(r,{['requests/'+r.diagnosticId+'/execution.json']:{stage:'persistence',success:false,error:error instanceof Error?{name:error.name,message:error.message,cause:error.cause}:error,automaticRetry:false}},{defer:true});}
 async generate(request:Readonly<ProviderRequest>,options:{signal?:AbortSignal;onPreview?:(text:string)=>void}):Promise<ProviderResult>{
  await this.assertReady();if(request.context.source!=='synthetic'&&(!this.prepare||this.#env.AI_BETA_EXTERNAL_DATA_APPROVED!=='true'))throw Error('External data authorization and privacy boundary required');
  const protectedRequest=request.context.source==='authorized'?this.prepare!(structuredClone(request)):undefined;
  const outbound=protectedRequest?.request??request;
  const stage=(request.responseContract.properties as any)?.version?.const===COMMAND_REVISION?'interpret':'workout';
  const cap=stage==='interpret'?LUNA_TEST_POLICY.plannerMaxCompletionTokens:LUNA_TEST_POLICY.workoutMaxCompletionTokens;
  const streaming=!!options.onPreview;
  // Only the dedicated read-only dialogue schema can enable provider streaming.
  if(streaming&&JSON.stringify((request.responseContract.properties as any)?.kind?.enum)!==JSON.stringify(['conversation','clarify']))throw Error('Only read-only dialogue may stream');
  const generation={maxCompletionTokens:cap,outputMode:LUNA_TEST_POLICY.outputMode};const expected=(streaming?streamingChatRequest:structuredChatRequest)(outbound,LUNA_MODEL,generation);
  const inputBytes=Buffer.byteLength(JSON.stringify(expected),'utf8');
  if(inputBytes>LUNA_TEST_POLICY.maximumInputUtf8Bytes){await this.save('preflight/'+hash(request.requestId)+'.json',{inputBytes,maximumInputUtf8Bytes:LUNA_TEST_POLICY.maximumInputUtf8Bytes,stage,sent:false,reserved:false,blocks:outbound.contextBlocks?.map(b=>({kind:b.kind,bytes:Buffer.byteLength(JSON.stringify(b),'utf8')}))});throw new LunaLocked('Контекст запроса превышает технический размер. Обращений к модели и изменений данных не было.');}
  const diagnosticId=hash(request.requestId),folder='requests/'+diagnosticId,plan=manualProposal(),budget=this.#storage??new PersistentBudget(resolve(this.directory,'manual-budget-ledger.json'),LUNA_TEST_POLICY.budgetRub,100),reservation=`luna-mvp:${plan.planHash}:${request.requestId}`,userRequestId=this.#userRequestId??request.requestId;
  const requestArtifact={operation:stage,request:expected,planHash:plan.planHash,...(protectedRequest?{privacyProjection:'server-pseudonyms/v1',sourceContextVersions:request.contextBlocks?.map(({kind,version,source,sha256})=>({kind,version,source,sha256}))}: {})};if(!this.#storage?.begin)await this.save(folder+'/request.json',requestArtifact);let sent=false,result:ProviderResult|undefined,httpResponse:{status:number;body:string}|undefined;
  const streamEvents:unknown[]=[];let firstVisibleMs:number|null=null,preview='';
  const adapter=new TimewebProvider({apiKey:this.#key,model:LUNA_MODEL,generation,timeoutMs:LUNA_TEST_POLICY.timeoutMs,onStreamEvent:event=>streamEvents.push(event),
   authorizeContext:async r=>{if(!protectedRequest||this.#env.AI_BETA_EXTERNAL_DATA_APPROVED!=='true'||stableJson(r)!==stableJson(outbound))throw Error('Authorized privacy projection required');await this.assertReady();},
   beforeRequest:async body=>{await this.assertReady();if(JSON.stringify(body)!==JSON.stringify(expected))throw Error('Request changed after preflight');if(this.#storage?.begin)await this.#storage.begin(reservation,LUNA_TEST_POLICY.requestReserveRub*1e6,JSON.parse(this.safe({[folder+'/request.json']:requestArtifact})));else await budget.reserve(reservation,LUNA_TEST_POLICY.requestReserveRub*1e6);},
   fetch:async(url,init)=>{if(sent)throw Error('Automatic retry forbidden');sent=true;const response=await(this.#transport??globalThis.fetch)(url,init);if(!streaming){const text=await response.clone().text();httpResponse={status:response.status,body:text};}return response;},
  } satisfies AdapterOptions);
  const started=performance.now();
  try{
   result=streaming?await adapter.generateStream(outbound,{signal:options.signal,onContent:(json,elapsedMs)=>{
    let text=partialAnswer(json);
    // Withhold incomplete pseudonyms and secret prefixes across arbitrary upstream chunks.
    const privateAt=text.lastIndexOf('CF_PRIVATE_');if(privateAt>=0&&!/^CF_PRIVATE_[a-f\d]+_\d+_X/.test(text.slice(privateAt)))text=text.slice(0,privateAt);
    for(let n=Math.max(11,this.#key.length)-1;n>0;n--)if(n<=11&&text.endsWith('CF_PRIVATE_'.slice(0,n))||this.#key&&n<this.#key.length&&text.endsWith(this.#key.slice(0,n))){text=text.slice(0,-n);break;}
    if(protectedRequest)text=String(protectedRequest.restore(text));text=String(redactSecret(text,this.#key));
    // Never release a partly restored token, escaped surrogate or replacement of already sent text.
    const unresolved=text.indexOf('CF_PRIVATE_');if(unresolved>=0)text=text.slice(0,unresolved);
    if(/[\uD800-\uDBFF]$/.test(text))text=text.slice(0,-1);
    if(text.startsWith(preview)&&text.length>preview.length){preview=text;firstVisibleMs??=elapsedMs;try{options.onPreview!(text);}catch{/* Browser disconnect never cancels the paid operation. */}}
   }}):await adapter.generate(outbound,options);
   if(result.streamTiming)result.streamTiming.firstVisibleMs=firstVisibleMs;
   const usage=lunaLedger().record(request.requestId,adapter,result.usage,result.elapsedMs??performance.now()-started,'received');
   const known=result.model===LUNA_MODEL&&result.usage.source==='provider'&&usage.estimatedCost!==null&&result.usage.outputTokens!==null&&result.usage.outputTokens<=cap;
   const receipt:LunaReceipt={...usage,userRequestId,stage,operation:stage==='interpret'?'interpret':'training',validation:'pending',testCredits:0,finishReason:result.finishReason??null,diagnosticId,financialKnown:known,...(result.streamTiming?{streamTiming:result.streamTiming}:{})};
   const settled=known&&usage.estimatedCost!<=LUNA_TEST_POLICY.requestReserveRub&&!!this.#storage?.settle;
   await this.receipt(receipt,{...(httpResponse?{[folder+'/http-response.json']:httpResponse}:{}),...(streaming?{[folder+'/stream-events.json']:streamEvents}:{}),[folder+'/model-response.json']:result},{settle:settled?reservation:undefined}); // One atomic durable checkpoint BEFORE JSON/finish/domain validation.
   if(!known){this.#blocked=true;await budget.mark(reservation,'uncertain');throw Error('Unknown real request charge');}
   if(usage.estimatedCost!>LUNA_TEST_POLICY.requestReserveRub){await budget.reserve(reservation+':overage',Math.ceil((usage.estimatedCost!-LUNA_TEST_POLICY.requestReserveRub)*1e6));await budget.mark(reservation+':overage','completed');}
   if(!settled)await budget.mark(reservation,'completed');return protectedRequest?{...result,output:protectedRequest.restore(result.output)}:result;
  }catch(e){
   if(sent){const snapshot=await budget.snapshot();if(snapshot.entries.some(r=>r.id===reservation&&r.status!=='completed')){
    this.#blocked=true;await budget.mark(reservation,'uncertain');
    if(!this.#receipts.has(request.requestId)){const unknown=e instanceof ProviderFailure&&e.usage?e.usage:{inputTokens:null,outputTokens:null,source:'unknown' as const};const usage=lunaLedger().record(request.requestId,adapter,unknown,performance.now()-started,'failed');await this.receipt({...usage,userRequestId,stage,operation:stage,validation:'failed',testCredits:0,finishReason:null,diagnosticId,financialKnown:false},httpResponse?{[folder+'/http-response.json']:httpResponse}:{});}
   }}
   await this.save(folder+'/provider-error.json',{name:e instanceof Error?e.name:'Error',message:e instanceof Error?e.message:String(e),sent,retried:false,...(streaming?{streamEvents}: {})});throw e;
  }
 }
}
