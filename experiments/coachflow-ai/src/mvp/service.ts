import {directProgramCommand,newClientOnly,calendarOnly,calendarWorkouts,operationalWorkouts,scopedDialogue,scopedCommandSystem} from '../beta/contextPlan.ts';
import {requestProfile,interpreterContext,requestedHistoryLimit} from '../beta/requestContext.ts';
import {resolveClientMentions,ambiguousClientMentions} from '../beta/clientNames.ts';
import {MvpLunaRuntime,LunaLocked,hash} from './luna/runtime.ts';
import {validateLunaCommand,makeCommandRequest,commandPayload,commandContext,administrativeContext,DIALOGUE_SYSTEM,DIALOGUE_SCHEMA} from './luna/command.ts';
import type {CommandScope,ValidatedCommand} from './luna/command.ts';
import {buildContext} from '../context.ts';
import {localUserError} from './errors.ts';
import {randomUUID} from 'node:crypto';
import {appendFile,mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {SecureAssistantService} from '../server/service.ts';
import {SyntheticTrainingRepository,AccessDenied,EmptyClientPreferences} from '../server/ports.ts';
import type {Principal} from '../server/ports.ts';
import type {AiProvider,DemoClient,UsageRecord} from '../contracts.ts';
import {createComplexScenario,syntheticMethodology} from '../server/complexComparison.ts';
import {LayeredContextBuilder,EmptyContextSource} from '../server/context.ts';
import {knowledgeMode} from '../server/knowledge.ts';
import {UsageLedger} from '../accounting.ts';
import type {ExplainedDraft} from '../server/programV3.ts';
import {MvpMockProvider} from './mock.ts';
import {TestCreditWallet,TEST_PRICES} from './credits.ts';
import type {AiOperation,CreditPrices} from './credits.ts';
import {LocalMvpStore} from './store.ts';
import {extractClientPreview} from './clientCapture.ts';
import type {ClientPreview} from './clientCapture.ts';
const digest=(v:unknown)=>hash(v);
import {planInteraction,clientCreationMode} from './interaction.ts';
import type {ScreenContext,InteractionPlan} from './interaction.ts';
import {toLocalDateValue} from '../../../../src/lib/localCalendarDate.ts';
import {trainingNotes} from '../beta/domain.ts';
import type {HostedDomain} from '../beta/domain.ts';
import {mentionedClientIds} from '../beta/scope.ts';
import {executeDomainTool,ToolClarification} from '../beta/tools.ts';
import type {ToolStep} from '../beta/tools.ts';
export interface ActionResult {action:string;clientId?:string;draftId?:string;savedId?:string;success:boolean;message:string;details?:string;requiresConfirmation?:boolean}
export interface Message {id:string;role:'user'|'assistant';text:string;draft?:ExplainedDraft;drafts?:ExplainedDraft[];clientPreview?:ClientPreview;clientCreatedId?:string;foundClientIds?:string[];results?:ActionResult[];duplicateIds?:string[]}
interface Chat {id:string;owner:string;title:string;revision:number;clientId:string;date:string;messages:Message[];clientPreview:ClientPreview|null;createdClientId:string|null;clientMode:'create'|'preview';lastClientIds:string[];pendingMessage?:string}
export interface Intent {conversationId:string;expectedRevision:number;message:string;clientId:string;date:string;context?:ScreenContext;planningId?:string;providerRevision?:number}
interface Quote {id:string;owner:string;intent:Intent;sourceMessage?:string;operation:AiOperation;credits:number;confirmationRequired:boolean;expiresAt:number;plan:InteractionPlan;providerMode:'mock'|'luna';providerRevision:number;planningRequestId?:string;interpretationSource?:'server'|'luna';reviewedDrafts?:Array<{draftId:string;draftRevision:number}>;clientPreview?:ClientPreview;realOperation?:AiOperation;domainRevisions?:Record<string,string>}
interface OperationRecord {owner:string;signature:string;status:'pending'|'completed'|'failed';phase?:string;progress?:ActionResult[];promise:Promise<unknown>;result?:unknown;error?:string}
function clientDemo(record:LocalMvpStore['state']['clients'][number]):DemoClient{
 const r=record.row,text=r.goal.toLowerCase();
 return{id:record.id,alias:[r.first_name,r.last_name].filter(Boolean).join(' '),goal:/сил/.test(text)?'strength':/мышц|масс|гипертроф/.test(text)?'hypertrophy':'fitness',experience:r.notes.match(/Опыт: (.+)/)?.[1]??'Не указан',preferredUnit:'kg',
  preferredExerciseIds:['33333333-3333-4333-8333-000000000076','33333333-3333-4333-8333-000000000129'],availableEquipment:['Без оборудования'],excludedExerciseIds:[],
  notes:`${r.goal?'Цель со слов тренера: '+r.goal:'Цель не указана; fitness — техническая категория прототипа, не установленная цель клиента.'}\nОграничения со слов тренера: ${r.limitations||'не указаны; это не означает отсутствие ограничений'}.\n${r.notes}\nОборудование не подтверждено. Для mock выбраны только упражнения без оборудования, не как предпочтения клиента. Доступность и безопасность проверяет тренер. История отсутствует.`};
}
export class LocalMvp {
 instanceId:string=randomUUID();
 private mode:'mock'|'luna'='mock';private providerRevision=0;readonly luna?:MvpLunaRuntime;
 private planning=new Map<string,{owner:string;signature:string;status:'pending'|'completed'|'failed';phase?:string;promise:Promise<Quote&{priceConfigured:boolean}>;quote?:Quote&{priceConfigured:boolean};error?:string}>();
 readonly repository:SyntheticTrainingRepository;readonly assistant:SecureAssistantService;readonly wallet:TestCreditWallet;readonly store:LocalMvpStore;
 private chats=new Map<string,Chat>();private quotes=new Map<string,Quote>();private operations=new Map<string,OperationRecord>();private queue:Promise<unknown>=Promise.resolve();
 private activeOperation:{id:string;operation:AiOperation}|null=null;
 readonly domain?:HostedDomain;readonly trainerId:string;
 readonly usage:UsageRecord[]=[];readonly creditEvents:unknown[]=[];readonly usageFile:string|null;
 private constructor(store:LocalMvpStore,prices:CreditPrices,provider:AiProvider,usageFile:string|null,luna?:MvpLunaRuntime,domain?:HostedDomain){
  if(provider.id!=='mock')throw Error('Only the registered server Luna runtime may enable a paid provider');
  this.domain=domain;this.trainerId=domain?.owner??'demo-trainer';this.luna=luna;const selected=()=>this.mode,mock=provider;const routed:AiProvider={get id(){return selected()==='luna'?'timeweb':mock.id;},get model(){return selected()==='luna'?luna!.model:mock.model;},generate:(r,o)=>selected()==='luna'?(luna?luna.generate(r,o):Promise.reject(new LunaLocked())):mock.generate(r,o)};
  const {data}=createComplexScenario();for(const row of store.state.clients)data.clients.push(clientDemo(row));
  this.repository=domain?.repository??new SyntheticTrainingRepository(data);this.store=store;this.wallet=new TestCreditWallet(prices);this.usageFile=usageFile;
  const defaults=new LayeredContextBuilder(),method=syntheticMethodology();
  const professional=defaults.sources.filter(s=>s.kind!=='methodology').map(s=>({kind:s.kind,load:async(scope:Parameters<typeof s.load>[0],r?:Parameters<typeof s.load>[1])=>this.domain&&r&&knowledgeMode(r)==='LOG'?new EmptyContextSource(s.kind).load():s.load(scope,r)}));
  this.assistant=new SecureAssistantService({data:this.repository,provider:routed,metric:(stage,ms)=>this.domain?.metric?.(stage,ms),contractVersion:'compact',explanationPolicy:'quarantine',
   validateProgram:(drafts,request)=>{if(this.mode!=='luna')return;for(const d of drafts){const current=request.targets.find(t=>t.draftId===d.id)?.current;if(!current)continue;
    if(!this.domain&&d.exercises.map(e=>e.exerciseId).join(',')!==current.exercises.map(e=>e.exerciseId).join(','))throw Error('Exercise replacement/reordering is not a supported local operation');
    if(this.activeOperation?.operation==='discuss'){const prescription=(e:typeof d.exercises[number])=>({exerciseId:e.exerciseId,sets:e.sets,restSeconds:e.restSeconds,variationValue:(e as any).variationValue,targetRir:(e as any).targetRir,loadMode:(e as any).loadMode,trainingFormat:(e as any).trainingFormat});
     if(digest(d.exercises.map(prescription))!==digest(current.exercises.map(prescription)))throw Error('Discussion must not change a prescription');}
   }},
   context:new LayeredContextBuilder([...professional,{kind:'methodology',load:async(scope,r)=>{if(this.domain){const rules=this.domain.journal.rules.filter(rule=>rule.clientId===null||scope.clientIds.includes(rule.clientId));return{version:'confirmed-methodology/v1',source:'explicit-coach-confirmation',available:rules.length>0,ownerTrainerId:scope.trainerId,published:false,clientIds:rules.flatMap(rule=>rule.clientId?[rule.clientId]:[]),content:rules,references:rules.map(rule=>({id:rule.id,version:rule.at,source:'explicit-coach-confirmation'}))};}return scope.clientIds.every(id=>id==='demo-client-f')?method.load(scope,r):new EmptyContextSource('methodology').load();}}]),
   preferences:{load:async(p,ids)=>{await this.repository.assertOwned(p,ids);const rows=store.state.clients.filter(r=>ids.includes(r.id));if(!rows.length)return new EmptyClientPreferences().load();
    return{version:'local-client-notes/v1',available:true,ownerTrainerId:p.trainerId,preferences:rows.map(r=>({clientId:r.id,values:{goal:r.row.goal,limitations:r.row.limitations,notes:this.domain?trainingNotes(r.row.notes):r.row.notes,source:this.domain?'explicit-coach-profile':'explicit-synthetic-coach-confirmation'}}))};}},
   ledgerFactory:()=>new UsageLedger({['timeweb/openai/gpt-6-luna']:{currency:'RUB',inputPerMillion:17.5,outputPerMillion:68,note:'Configured Luna estimate, not invoice; reasoning included in output and cache not added.'},[`mock/${provider.model}`]:{currency:'RUB',inputPerMillion:17.5,outputPerMillion:68,note:'Hypothetical Luna cost of mock-estimated tokens; no API request or charge.'}}),
   usage:{append:async r=>{this.usage.push(structuredClone(r));await this.log({type:'provider_usage',...this.activeOperation,...r});}},
  });
 }
 static async create(options:{file?:string|null;usageFile?:string|null;prices?:CreditPrices;provider?:AiProvider;luna?:MvpLunaRuntime;checkpoint?:MvpCheckpoint;testTopUp?:number;recoverInterrupted?:boolean;domain?:HostedDomain}={}){
  const store=options.domain??new LocalMvpStore(options.file??null);await store.load();if(options.checkpoint)store.state=structuredClone(options.checkpoint.store);if(options.domain)await options.domain.refresh();
  const app=new LocalMvp(store,options.prices??TEST_PRICES,options.provider??new MvpMockProvider(),options.usageFile??null,options.luna,options.domain);
  if(options.testTopUp!==undefined)app.wallet.setInitialTopUp(options.testTopUp);
  const restoreStarted=performance.now();if(options.checkpoint)await app.hydrate(options.checkpoint,options.recoverInterrupted!==false);options.domain?.metric?.('dialogue_restore',performance.now()-restoreStarted);return app;
 }
 private async log(value:unknown){if(this.usageFile){await mkdir(dirname(this.usageFile),{recursive:true});await appendFile(this.usageFile,JSON.stringify({at:new Date().toISOString(),...value as object})+'\n',{mode:0o600});}}
 private chat(p:Principal,id:string){const c=this.chats.get(id);if(!c||c.owner!==p.trainerId)throw new AccessDenied();return c;}
 private async owned(p:Principal,c:Chat){await this.repository.assertOwned(p,c.clientId?[c.clientId]:[]);await this.assistant.snapshot(p,c.id);}
 private serial<T>(fn:()=>Promise<T>):Promise<T>{const next=this.queue.catch(()=>undefined).then(fn);this.queue=next;return next;}
 async providerStatus(){const luna=this.luna?await this.luna.status():null;return{mode:this.mode,revision:this.providerRevision,label:this.mode==='mock'?'Mock':'Luna · Timeweb',ready:this.mode==='mock'||!!luna?.ready,luna,diagnostics:this.luna?await this.luna.diagnostics():[],requestTotals:this.luna?await this.luna.requestTotals():[]};}
 async useProvider(p:Principal,mode:'mock'|'luna'){return this.serial(async()=>{await this.repository.assertOwned(p,[]);if(!['mock','luna'].includes(mode))throw new AccessDenied();if(mode==='luna'&&!this.luna)throw new LunaLocked();if(mode!==this.mode){this.mode=mode;this.providerRevision++;}});}
 async selectProvider(p:Principal,mode:'mock'|'luna'){await this.useProvider(p,mode);return this.bootstrap(p);}
 async planningStatus(p:Principal,id:string){const record=this.planning.get(id);if(!record||record.owner!==p.trainerId)throw new AccessDenied();return{status:record.status,quote:record.quote,error:record.error,phase:record.phase};}
 async quote(p:Principal,intent:Intent,stream?:{onPreview:(text:string)=>void}){
  if(this.mode!=='luna'){const revision=this.providerRevision;return this.serial(()=>{if(this.mode!=='mock'||this.providerRevision!==revision)throw Error('Провайдер изменился. Повторите оценку операции.');return this.prepareQuote(p,intent);});}
  if(!intent.planningId||!/^[-a-zA-Z0-9]{10,100}$/.test(intent.planningId)||intent.providerRevision!==this.providerRevision)throw Error('Провайдер изменился или отсутствует идентификатор запроса. Обновите интерфейс.');
  const key=intent.planningId,signature=digest({intent,revision:this.providerRevision}),prior=this.planning.get(key);
  if(prior){if(prior.owner!==p.trainerId||prior.signature!==signature)throw new AccessDenied();return prior.promise;}
  const revision=this.providerRevision;
  const record:{owner:string;signature:string;status:'pending'|'completed'|'failed';promise:Promise<Quote&{priceConfigured:boolean}>;quote?:Quote&{priceConfigured:boolean};error?:string}={owner:p.trainerId,signature,status:'pending',promise:Promise.resolve(null as never)};
  record.promise=this.serial(async()=>{if(this.mode!=='luna'||this.providerRevision!==revision)throw Error('Провайдер изменился. Отправьте запрос заново вручную.');const q=await this.prepareQuote(p,intent,stream);record.status='completed';record.quote=q;return q;}).catch(e=>{record.status='failed';record.error=localUserError(e);throw e;});
  this.planning.set(key,record);return record.promise;
 }
 async bootstrap(p:Principal,summary=false){await this.repository.assertOwned(p,[]);return{serverSessionId:this.instanceId,clients:await this.repository.clients(p,(await this.repository.fixture(p)).clients.map(c=>c.id)),clientCards:summary?[]:this.store.state.clients.filter(r=>r.row.trainer_id===p.trainerId).map(r=>({id:r.id,...r.row})),
  catalog:await this.repository.catalog(p),conversations:[...this.chats.values()].filter(c=>c.owner===p.trainerId).map(c=>({id:c.id,title:c.title})),credits:this.wallet.snapshot(),model:'openai/gpt-6-luna',provider:this.mode,providerInfo:await this.providerStatus(),syntheticOnly:!this.domain,snapshotDate:this.domain?.fixture.asOf??'2026-11-30',
  savedWorkouts:this.store.state.workouts.filter(w=>w.snapshot.trainer_id===p.trainerId).map(w=>({id:w.snapshot.id,name:w.snapshot.name,date:w.snapshot.scheduled_date,time:w.snapshot.scheduled_time,clientId:w.snapshot.client_id})),
  workouts:summary?[]:this.store.state.workouts.filter(w=>w.snapshot.trainer_id===p.trainerId).map(w=>({snapshot:w.snapshot,program:w.aiMetadata})),capabilities:{createClient:true,createTraining:true,batchTraining:true,revisePlan:true,voice:false,actualSets:!!this.domain,finish:!!this.domain,reschedule:!!this.domain}};}
 async createChat(p:Principal){const snapshot=await this.assistant.create(p);const chat:Chat={id:snapshot.id,owner:p.trainerId,title:'Новый диалог',revision:0,clientId:this.domain?'':'demo-client-f',date:toLocalDateValue(new Date()),messages:[],clientPreview:null,createdClientId:null,clientMode:'preview',lastClientIds:[]};this.chats.set(chat.id,chat);return this.view(p,chat.id);}
 async view(p:Principal,id:string){const c=this.chat(p,id);await this.owned(p,c);return{chat:structuredClone(c),conversation:await this.assistant.snapshot(p,id),credits:this.wallet.snapshot(),saved:this.store.state.workouts.filter(w=>w.snapshot.trainer_id===p.trainerId).map(w=>({draftId:w.draftId,draftRevision:w.draftRevision,id:w.snapshot.id}))};}
 private async context(p:Principal,value:ScreenContext|undefined){
  if(!value)return undefined;
  if(!['ai','dashboard','builder','active','client','calendar','clients'].includes(value.screen)||Object.keys(value).some(k=>!['screen','clientId','workoutId','date','time','timezone','editorDirty'].includes(k)))throw new AccessDenied();
  if(value.timezone){try{new Intl.DateTimeFormat('en',{timeZone:value.timezone});}catch{throw new AccessDenied();}}
  const result=structuredClone(value);if(result.clientId)await this.repository.assertOwned(p,[result.clientId]);
  if(result.workoutId){const w=this.store.state.workouts.find(w=>w.snapshot.id===result.workoutId&&w.snapshot.trainer_id===p.trainerId);if(!w)throw new AccessDenied();
   if(result.clientId&&result.clientId!==w.snapshot.client_id)throw Error('Уточните контекст: клиент и тренировка не совпадают.');
   result.clientId=w.snapshot.client_id;result.date=w.snapshot.scheduled_date??result.date;result.time=w.snapshot.scheduled_time?.slice(0,5)??result.time;
  }return result;
 }
 private duplicateIds(preview:ClientPreview){const name=(s:string)=>s.trim().toLowerCase().replace(/ё/g,'е').replace(/\s+/g,' ');return this.store.state.clients.filter(c=>name(c.row.first_name)===name(preview.first_name)&&(!preview.last_name||name(c.row.last_name)===name(preview.last_name))).map(c=>c.id);}
 private async prepareQuote(p:Principal,intent:Intent,stream?:{onPreview:(text:string)=>void}){const c=this.chat(p,intent.conversationId);await this.owned(p,c);
  const required=['clientId','conversationId','date','expectedRevision','message'];
  if(!intent||required.some(k=>!Object.hasOwn(intent,k))||Object.keys(intent).some(k=>![...required,'context','planningId','providerRevision'].includes(k))||c.revision!==intent.expectedRevision||typeof intent.message!=='string'||!intent.message.trim()||intent.message.length>10000)throw Error('Диалог изменился или сообщение недопустимо. Обновите диалог.');
  if(intent.clientId)await this.repository.assertOwned(p,[intent.clientId]);const context=await this.context(p,intent.context),clients=(await this.repository.fixture(p)).clients;
  const snapshot=await this.assistant.snapshot(p,c.id);let interpreted:ValidatedCommand|undefined,planningRequestId:string|undefined,interpretationSource:'server'|'luna'|undefined;
  // A manual retry may reuse only a completed, entirely failed attempt in this exact chat revision.
  // Partial writes and interrupted/uncertain operations are never treated as permission to repeat.
  if(this.domain&&!c.pendingMessage&&/^(?:попробуй\s+(?:еще|ещё)\s+раз|попробуй\s+снова|повтори(?:\s+запрос)?)[.!?\s]*$/iu.test(intent.message)){
   const last=c.messages.at(-1),prior=[...this.quotes.values()].reverse().find(q=>q.owner===p.trainerId&&q.intent.conversationId===c.id&&q.intent.expectedRevision===c.revision-1),completed=[...this.operations.entries()].find(([,op])=>{const r=op.result as {chat?:Chat;messages?:Message[]}|undefined;return op.owner===p.trainerId&&op.status==='completed'&&(r?.messages??r?.chat?.messages)?.at(-1)?.id===last?.id;});
   if(prior?.sourceMessage&&completed&&last?.results?.length&&last.results.every(r=>!r.success&&!r.savedId)&&!Object.keys(this.domain.journal.operations).some(key=>key.startsWith(c.id+':'+completed[0]+':'))&&!Object.values(this.domain.journal.operations).some(op=>op.status!=='completed'))c.pendingMessage=prior.sourceMessage;
  }
  const cancelled=!!c.pendingMessage&&/^(?:отмена|отмени|не надо|не нужно)(?:\s|[.!?]|$)/iu.test(intent.message),sourceMessage=cancelled?'':c.pendingMessage?c.pendingMessage+'\nУточнение тренера: '+intent.message:intent.message;
  if(cancelled)interpreted={plan:{kind:'clarify',save:false,targets:[],unsupported:[],message:'Запрос отменён. Ничего не сохранено.'},operation:'client_capture',duplicateConfirmed:false};
  let reviewedDrafts:Quote['reviewedDrafts'];
  const lastReply=c.messages.at(-1),pendingDrafts=lastReply?.drafts?.filter(d=>lastReply.results?.some(r=>r.requiresConfirmation&&r.clientId===d.clientId));
  if(this.domain&&!c.pendingMessage&&/^(?:да|подтверждаю|сохрани|сохраняй|да[ ,]+сохрани)[.!?\s]*$/iu.test(intent.message)&&pendingDrafts?.length===1&&(!(context?.clientId||intent.clientId)||(context?.clientId||intent.clientId)===pendingDrafts[0].clientId)&&lastReply?.results?.every(r=>r.success)){
   const d=pendingDrafts[0];reviewedDrafts=[{draftId:d.id,draftRevision:d.revision}];interpreted={plan:{kind:'training',save:true,targets:[{clientId:d.clientId,date:d.date,time:null,message:sourceMessage}],unsupported:[]},operation:'generate',duplicateConfirmed:false};interpretationSource='server';
  }
  if(this.mode==='luna'&&!cancelled&&!interpreted){
   if(!this.luna)throw new LunaLocked();await this.luna.assertReady();planningRequestId='planning-'+intent.planningId;this.luna.setUserRequest(planningRequestId);
   const aliases=[...(this.domain?.journal.clientAliases??[])];for(const rule of this.domain?.journal.rules??[]){const alias=rule.clientId?rule.text.match(/(?:называй|зови|псевдоним(?:ом)?|прозвище)\s*[«"']?([\p{L}-]{2,40})/iu)?.[1]:undefined;if(alias)aliases.push({clientId:rule.clientId!,alias,confirmedAt:rule.at,source:'coach-confirmation'});}
   if(this.domain&&c.pendingMessage&&intent.message.trim().split(/\s+/).length<=3&&/клиент|профил|имя|кого/iu.test(c.messages.at(-1)?.text??'')){const chosen=resolveClientMentions(clients,intent.message,aliases),ids=[...new Set(chosen.map(r=>r.clientId))],alias=c.pendingMessage.match(/для\s+([\p{L}-]{2,40})/iu)?.[1];if(ids.length===1&&alias&&!aliases.some(a=>a.clientId===ids[0]&&a.alias.toLowerCase()===alias.toLowerCase())){const existing=resolveClientMentions(clients,alias,aliases),record={clientId:ids[0],alias,confirmedAt:new Date().toISOString(),source:'coach-confirmation' as const};if(!existing.length)(this.domain.journal.clientAliases??=[]).push(record);aliases.push(record);}}
   const scope:CommandScope={aliases,field:!!this.domain,clients,workouts:this.store.state.workouts.filter(w=>w.snapshot.trainer_id===p.trainerId).map(w=>({id:w.snapshot.id,clientId:w.snapshot.client_id,date:w.snapshot.scheduled_date,time:w.snapshot.scheduled_time})),drafts:snapshot.drafts.map(d=>({id:d.id,clientId:d.clientId,date:d.date})),context,
    fallbackWorkoutId:[...c.messages].reverse().flatMap(m=>m.results??[]).find(r=>r.success&&r.savedId&&this.store.state.workouts.some(w=>w.snapshot.id===r.savedId))?.savedId,fallbackClientId:intent.clientId||(c.lastClientIds.length===1?c.lastClientIds[0]:undefined),fallbackDate:intent.date||undefined,dialogue:c.messages.map(m=>({role:m.role,source:'text' as const,text:m.text})),preview:c.clientPreview,message:sourceMessage,currentLocalDay:context?.timezone?new Intl.DateTimeFormat('sv-SE',{timeZone:context.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()):toLocalDateValue(new Date())};
   const preparing=intent.planningId?this.planning.get(intent.planningId):undefined;if(preparing)preparing.phase='Подбираю контекст запроса';
   const contextStarted=performance.now(),captureOnly=newClientOnly(sourceMessage),calendar=calendarOnly(sourceMessage),profile=this.domain?(c.clientPreview?'administration':requestProfile(sourceMessage)):'program',readOnly=!!this.domain&&['dialogue','analysis'].includes(profile),light=!!this.domain&&!readOnly;const data=await this.repository.fixture(p),namedClients=this.domain?new Set(mentionedClientIds(scope)):null,selected=this.domain?clients.filter(client=>(!captureOnly&&(profile!=='dialogue'||!!context?.clientId||/клиент|истори|прогресс|для него|для не[её]|ему|е[её] программу/iu.test(sourceMessage))&&client.id===(context?.clientId??scope.fallbackClientId))||(!captureOnly&&namedClients!.has(client.id))).map(c=>c.id):clients.map(c=>c.id),fullContext=buildContext(data,selected,{historyLimit:this.domain?requestedHistoryLimit(sourceMessage):undefined,fullHistory:!!this.domain&&/всю\s+историю|все\s+прошлые\s+тренировки|за\s+весь\s+период/iu.test(intent.message)}),providerContext=light?administrativeContext(fullContext,sourceMessage,this.domain!.snapshots.filter(w=>w.id===context?.workoutId).flatMap(w=>w.workout_exercises.map(e=>e.exercise_id))):fullContext,trimmed=this.domain?interpreterContext(providerContext,profile,/истори|прогресс/iu.test(sourceMessage)):providerContext;if(!this.domain){providerContext.evidence=[];providerContext.historyCounts={};}
   if(this.domain&&readOnly&&context?.workoutId){const ids=new Set(this.domain.snapshots.filter(w=>w.id===context.workoutId).flatMap(w=>w.workout_exercises.map(e=>e.exercise_id)));trimmed.catalog=providerContext.catalog.filter(e=>ids.has(e.id));}
   if(captureOnly||calendar){trimmed.catalog=[];trimmed.evidence=[];trimmed.historyCounts={};}scope.allowedTools=captureOnly?['create_client','find_clients']:calendar?['schedule','reschedule','cancel_schedule','schedule_list','free_slots','find_clients']:undefined;scope.readOnly=readOnly;scope.catalog=trimmed.catalog;scope.evidence=trimmed.evidence;const request=makeCommandRequest(scope,trimmed,planningRequestId);if(scope.allowedTools)request.system=scopedCommandSystem(request.system,scope.allowedTools);if(readOnly){request.system=DIALOGUE_SYSTEM;request.responseContract=structuredClone(DIALOGUE_SCHEMA);}
   const candidates=ambiguousClientMentions(resolveClientMentions(clients,sourceMessage,aliases));
   const target=sourceMessage.match(/для\s+([\p{L}-]{2,40})/iu)?.[1],unknown=profile==='program'&&target&&!namedClients?.size&&!/^(него|не[её]|клиента|всех|каждого|следующей|следующего|нового|группы)$/iu.test(target);
   if(candidates.length||unknown){const names=[...new Set(candidates.length?candidates.map(r=>r.name):clients.map(c=>c.alias).slice(0,8))];interpreted={plan:{kind:'clarify',save:false,targets:[],unsupported:[],message:'Уточните профиль клиента: '+names.join('; ')+'. Исходная команда сохранена.'},operation:'client_capture',duplicateConfirmed:false};}else{
   const direct=this.domain&&!c.clientPreview?directProgramCommand(scope,intent.message):undefined;
   if(direct){try{interpreted=validateLunaCommand(direct,scope);}catch{interpreted=undefined;}if(interpreted){await this.luna.assertCapacity(interpreted.plan.targets.length);interpretationSource='server';}}
   if(!interpreted){
   request.dialogue=captureOnly&&!c.clientPreview&&!/выше|ранее|раньше|предыдущ|как у|как в|такой же|тот же/iu.test(sourceMessage)?[]:scopedDialogue(request.dialogue,sourceMessage);
   request.contextBlocks=await (light?new LayeredContextBuilder(['knowledge','examples','methodology'].map(k=>new EmptyContextSource(k as 'knowledge'|'examples'|'methodology'))):this.assistant.dependencies.context!).build({trainerId:p.trainerId,clientIds:selected},request);
   const modelContext=commandContext(trimmed) as Record<string,unknown>;if(light)modelContext.clients=trimmed.clients.map(c=>({id:c.id,alias:c.alias,preferredUnit:c.preferredUnit}));
   const block=request.contextBlocks.find(b=>b.kind==='client')!;block.version='luna-command-scope/v3';block.source=this.domain?'authenticated-database':'authorized-local-synthetic-scope';block.content={...commandPayload(this.domain?{...scope,clients:clients.filter(c=>selected.includes(c.id)),drafts:scope.drafts.filter(d=>selected.includes(d.clientId)),workouts:readOnly||captureOnly?[]:calendar?calendarWorkouts(scope):operationalWorkouts({...scope,workouts:scope.workouts.filter(w=>selected.includes(w.clientId))}),dialogue:[]}:scope),...(this.domain?{selectedContext:modelContext,selectedWorkouts:this.domain.snapshots.filter(w=>selected.includes(w.client_id)&&(w.id===context?.workoutId||intent.message.includes(w.id)))}: {})};if(this.domain)delete (block.content as Record<string,unknown>).message;block.sha256=digest(block.content);
   const system=request.contextBlocks.find(b=>b.kind==='system')!;system.version=this.domain?'luna-command/v2+field':'luna-command/v2';system.sha256=digest(system.content);
   try{
    const contextMs=performance.now()-contextStarted;if(preparing)preparing.phase=readOnly?'Готовлю профессиональный ответ':'Анализирую команду';const result=await this.luna.generate(request,readOnly&&stream?{onPreview:stream.onPreview}:{});const validationStarted=performance.now();const receipt=this.luna.getReceipt(planningRequestId);if(receipt)this.usage.push(receipt);
    if(preparing)preparing.phase='Проверяю ответ помощника';
    if(result.finishReason!=='stop')throw Error('Incomplete command response');
    interpreted=validateLunaCommand(typeof result.output==='string'?JSON.parse(result.output):result.output,scope);interpretationSource='luna';
    await this.repository.assertOwned(p,interpreted.plan.targets.map(t=>t.clientId));this.domain?.metric?.('command_context',contextMs);this.domain?.metric?.('command_validation',performance.now()-validationStarted);await this.luna.validate(planningRequestId,true,undefined,interpreted.plan.kind==='workflow'?'workflow:'+interpreted.plan.steps!.map(s=>s.tool).join('+'):interpreted.operation);
    if(interpreted.plan.kind==='training')await this.luna.assertCapacity(interpreted.plan.targets.length);
    if(interpreted.plan.kind==='workflow'){const count=interpreted.plan.steps!.filter(s=>['generate_training','revise_training'].includes(s.tool)).length;if(count)await this.luna.assertCapacity(count);}
   }catch(e){await this.luna.validate(planningRequestId,false,e);if(e instanceof ToolClarification){const name=providerContext.catalog.find(c=>c.id===e.exerciseId)?.name;interpreted={plan:{kind:'clarify',save:false,targets:[],unsupported:[],message:(name?name+'. ':'')+e.question},operation:'client_capture',duplicateConfirmed:false};}else throw e;}
   }
  }
  }
  let plan=interpreted?.plan??planInteraction(intent.message,clients,{clientId:intent.clientId||(c.lastClientIds.length===1?c.lastClientIds[0]:undefined),date:intent.date||undefined},context);
  if(!interpreted&&c.clientPreview&&!clientCreationMode(intent.message)&&!/трениров|программ|найди/iu.test(intent.message))plan={kind:'client',save:c.clientMode==='create',targets:[],unsupported:[]};
  if(!interpreted&&context?.screen==='active'&&plan.kind==='training'&&!plan.save&&!/предложи|черновик|объясни|почему/iu.test(intent.message))plan={kind:'unsupported',save:false,targets:[],unsupported:['Изменение оставшейся активной программы пока не подключено. Выполненные и запланированные подходы не изменены.']};
  if(plan.targets.length)await this.repository.assertOwned(p,plan.targets.map(t=>t.clientId));
  const revision=plan.targets.length&&plan.targets.every(t=>!!t.workoutId||snapshot.drafts.some(d=>d.clientId===t.clientId&&d.date===t.date));
  const operation:AiOperation=interpreted?.operation??(plan.kind==='client'?'client_capture':revision?/почему|объясни|обоснован|расскажи/i.test(intent.message)?'discuss':'revise':'generate');
  const credits=reviewedDrafts?0:plan.kind==='workflow'?plan.steps!.reduce((n,s)=>n+(['generate_training','revise_training'].includes(s.tool)?this.wallet.prices[s.tool==='generate_training'?'generate':'revise']??0:this.wallet.prices.client_capture??0),0):['clarify','unsupported','find'].includes(plan.kind)?0:(this.wallet.prices[operation]??0)*(plan.kind==='training'?plan.targets.length:1);
  if(credits>this.wallet.snapshot().total)throw Error('Недостаточно тестовых AI-кредитов.');
  const referenced=new Set([...(plan.steps??[]).map(s=>s.args.workoutId),...plan.targets.map(t=>t.workoutId)].filter((id):id is string=>typeof id==='string'&&!id.startsWith('$')));
  const domainRevisions=this.domain?Object.fromEntries(this.store.state.workouts.filter(w=>referenced.has(w.snapshot.id)).map(w=>[w.snapshot.id,w.snapshot.edit_revision??''])):undefined;
  const quote:Quote={interpretationSource,...(reviewedDrafts?{reviewedDrafts}:{}),id:randomUUID(),owner:p.trainerId,intent:structuredClone(intent),sourceMessage,operation,credits,confirmationRequired:credits>=(this.domain?50:10),expiresAt:Date.now()+5*60e3,plan,providerMode:this.mode,providerRevision:this.providerRevision,...(domainRevisions?{domainRevisions}:{}),...(planningRequestId?{planningRequestId}:{}),...(interpreted?.clientPreview?{clientPreview:interpreted.clientPreview}:{}),...(interpreted?{realOperation:interpreted.operation}:{})};this.quotes.set(quote.id,quote);
  return{...quote,priceConfigured:this.wallet.prices[operation]!==null};
 }
 private attention(draft:ExplainedDraft):ExplainedDraft{
  const d=structuredClone(draft),row=this.store.state.clients.find(c=>c.id===d.clientId)?.row,first=d.exercises[0];
  const knownLimit=!!row?.limitations&&!/^(?:нет|не указаны|без ограничений|неизвестн)/iu.test(row.limitations),minor=Number(row?.notes.match(/Возраст:\s*(\d+)/)?.[1]??100)<18;
  const stale=d.exercises.some(e=>e.warnings.some(w=>w.code==='stale_history'));
  if((knownLimit||minor||stale)&&first){const review=d.prescriptionReview??{policyVersion:'local-review/v1' as const,confirmationRequired:false,issues:[]};
   if(!review.issues.some(i=>i.code==='context_review'))review.issues.push({code:'context_review',severity:'confirmation',exerciseId:first.exerciseId,message:knownLimit||minor?'Есть ограничения со слов тренера или несовершеннолетний возраст. Проверьте программу с их учётом перед сохранением.':'История нагрузки устарела. Проверьте актуальную переносимость перед сохранением.',evidenceIds:[],details:{source:this.domain?'explicit-coach-profile':'explicit-synthetic-context'}});
   review.confirmationRequired=true;d.prescriptionReview=review;
  }return d;
 }
 private async createClient(p:Principal,c:Chat,key:string,preview:ClientPreview){
  const record=await this.store.createClient(p,key,preview);if(!(await this.repository.fixture(p)).clients.some(r=>r.id===record.id))await this.repository.addSyntheticClient(p,clientDemo(record));
  await this.assistant.includeCreatedClient(p,c.id,record.id);c.clientPreview=null;c.createdClientId=record.id;c.clientId=record.id;c.lastClientIds=[record.id];return record;
 }
 async execute(p:Principal,quoteId:string,id:string,confirmed:boolean){
  const quote=this.quotes.get(quoteId);if(!quote||quote.owner!==p.trainerId||!/^[-a-zA-Z0-9]{10,100}$/.test(id))throw new AccessDenied();
  const chat=this.chat(p,quote.intent.conversationId);await this.owned(p,chat);const signature=digest({quoteId,intent:quote.intent}),prior=this.operations.get(id);
  if(prior){if(prior.owner!==p.trainerId||prior.signature!==signature)throw new AccessDenied();return prior.promise;}
  if(quote.providerMode!==this.mode||quote.providerRevision!==this.providerRevision)throw Error('Провайдер изменился. Отправьте запрос заново вручную.');
  if(quote.expiresAt<Date.now()||quote.confirmationRequired&&!confirmed)throw Error('Требуется актуальное подтверждение расхода кредитов.');
  const record:OperationRecord={owner:p.trainerId,signature,status:'pending',promise:Promise.resolve()};
  record.promise=this.serial(async()=>{
   if(quote.providerMode!==this.mode||quote.providerRevision!==this.providerRevision)throw Error('Провайдер изменился. Отправьте запрос заново вручную.');
   if(quote.expiresAt<Date.now()||chat.revision!==quote.intent.expectedRevision)throw Error('Диалог изменился или оценка истекла. Повторите оценку операции.');
   if(this.domain){await this.domain.lockEntities?.([...new Set([...quote.plan.targets.map(t=>'client:'+t.clientId),...(quote.plan.steps??[]).flatMap(s=>typeof s.args.clientId==='string'&&!s.args.clientId.startsWith('$')?['client:'+s.args.clientId]:[])])]);if(quote.intent.context?.editorDirty&&Object.keys(quote.domainRevisions??{}).length)throw Error('Требуется сначала сохранить изменения открытой тренировки.');for(const [workoutId,revision]of Object.entries(quote.domainRevisions??{})){if((await this.domain.snapshot(workoutId)).edit_revision!==revision)throw Error('Тренировка изменилась после подготовки команды. Проверьте актуальные данные.');}}
   if(this.domain&&!this.domain.includeHistory&&(quote.plan.kind==='training'||quote.plan.steps?.some(s=>['generate_training','revise_training'].includes(s.tool)))){if(this.domain.reuseRequestReads&&!quote.intent.context?.workoutId)this.domain.historyClientIds=[...new Set([...quote.plan.targets.map(t=>t.clientId),...(quote.plan.steps??[]).flatMap(s=>typeof s.args.clientId==='string'&&!s.args.clientId.startsWith('$')?[s.args.clientId]:[])])];this.domain.includeHistory=true;await this.domain.refresh();}
   await this.owned(p,chat);await this.context(p,quote.intent.context);this.wallet.reserve(id,quote.operation,quote.credits);this.activeOperation={id,operation:quote.operation};this.luna?.setUserRequest(quote.planningRequestId??id);const usageStart=this.usage.length;
   try{
    const plan=quote.plan,reply:Message={id:randomUUID(),role:'assistant',text:''};let charged=0,needsClarification=false;
    if(quote.reviewedDrafts){reply.results=await this.persistReviewedDrafts(p,chat.id,quote.reviewedDrafts,true);reply.text='Результаты сохранения:';}else if(plan.kind==='client'){
     const started=performance.now(),preview=quote.providerMode==='luna'?structuredClone(quote.clientPreview!):extractClientPreview(quote.intent.message,chat.clientPreview??undefined),provider=this.assistant.dependencies.provider;
     if(quote.providerMode==='mock'){const ledger=new UsageLedger({[`mock/${provider.model}`]:{currency:'RUB',inputPerMillion:17.5,outputPerMillion:68,note:'Mock extraction; no paid API.'}});
     const receipt=ledger.record('capture:'+id,provider,{inputTokens:Math.ceil(Buffer.byteLength(quote.intent.message)/4),outputTokens:Math.ceil(Buffer.byteLength(JSON.stringify(preview))/4),reasoningTokens:0,cacheReadTokens:0,cacheWriteTokens:0,source:'estimated'},performance.now()-started,'received');
     this.usage.push(receipt);await this.log({type:'provider_usage',...this.activeOperation,...receipt});}
     const duplicates=this.duplicateIds(preview);chat.clientMode=plan.save?'create':'preview';reply.clientPreview=structuredClone(preview);
     if(!preview.first_name){chat.clientPreview=preview;reply.text='Как зовут клиента? Для создания обязательно только имя.';}
     else if(plan.save&&duplicates.length&&!/создай\s+отдельного\s+клиента/iu.test(quote.intent.message)){chat.clientPreview=preview;reply.duplicateIds=duplicates;reply.text='Клиент с таким именем уже есть. Откройте существующую карточку или уточните, что нужно создать отдельного клиента.';}
     else if(plan.save){const saved=await this.createClient(p,chat,`${chat.id}:client:${id}`,preview);reply.clientCreatedId=saved.id;reply.text=`Клиент ${saved.row.first_name} создан.`;reply.results=[{action:'create_client',success:true,clientId:saved.id,savedId:saved.id,message:this.domain?'Карточка клиента сохранена.':'Карточка сохранена локально.'}];}
     else{chat.clientPreview=preview;reply.text='Черновик карточки. Ничего не сохранено.';}
     charged=quote.credits;
    }else if(plan.kind==='workflow'){
     if(!this.domain)throw new AccessDenied();reply.results=[];record.progress=reply.results;reply.drafts=[];const results=new Map<string,Record<string,any>>();
     for(const [index,raw]of plan.steps!.entries()){
      if(raw.dependsOn.some(dep=>!results.has(dep))){reply.results.push({action:raw.tool,success:false,message:'Действие пропущено: необходимый предыдущий шаг не завершён.'});continue;}
      const stepStarted=performance.now(),key=`${chat.id}:${id}:step:${index}`,step=structuredClone(raw);try{for(const [k,v]of Object.entries(step.args)){if(typeof v==='string'&&v.startsWith('$')){const m=/^\$([a-z][a-z0-9_-]*)\.(clientId|workoutId|draftId)$/.exec(v);if(!m||!step.dependsOn.includes(m[1])||!results.get(m[1])?.[m[2]])throw new AccessDenied();step.args[k]=results.get(m[1])![m[2]];}}
       record.phase=({create_client:'Создаю клиента',record_workout:'Записываю тренировку',record_sets:'Записываю подходы',finish_workout:'Завершаю тренировку',generate_training:'Составляю тренировку',revise_training:'Изменяю программу'} as Record<string,string>)[step.tool]??'Выполняю действие';
       // The next durable side-effect fence persists this phase together with the pending operation.
       let result:Record<string,any>;
       if(step.tool==='generate_training'||step.tool==='revise_training'){
        const scheduled=step.tool==='generate_training'&&step.args.save?plan.steps!.filter(s=>s.tool==='schedule'&&results.has(s.id)).map(s=>results.get(s.id)!).filter(r=>r.clientId===step.args.clientId).map(r=>this.domain!.state.workouts.find(w=>w.snapshot.id===r.workoutId)?.snapshot).filter(w=>w&&w.scheduled_date===step.args.date&&(step.args.time==null||w.scheduled_time?.slice(0,5)===step.args.time)&&w.status==='scheduled'&&!w.workout_exercises.length):[];
        if(scheduled.length>1)throw Error('Уточните занятие: найдено несколько только что созданных записей для этой программы.');
        const slot=scheduled[0];const generated=await this.workflowTraining(p,chat,step,key,quote.sourceMessage??quote.intent.message,slot?{id:slot.id,revision:slot.edit_revision??'',time:slot.scheduled_time?.slice(0,5)??null}:undefined);result=generated.result;reply.drafts.push(generated.draft);if(!result.requiresConfirmation&&!result.partial)results.set(step.id,result);charged+=this.wallet.prices[step.tool==='generate_training'?'generate':'revise']??0;
       }else{result=await executeDomainTool(this.domain,p,key,step,async phase=>{record.phase=phase;});if(!result.partial)results.set(step.id,result);charged+=this.wallet.prices.client_capture??0;}
       reply.results.push({action:step.tool,success:!result.partial,clientId:result.clientId,savedId:result.workoutId??(step.tool==='create_client'?result.clientId:undefined),message:result.message,...(result.details?{details:result.details}:{}),requiresConfirmation:result.requiresConfirmation});
       if(step.tool==='create_client'&&result.clientId){const row=this.domain.state.clients.find(r=>r.id===result.clientId)!.row;reply.clientPreview={...row,extras:row.notes.match(/Возраст:\s*(\d+)/u)?{age:row.notes.match(/Возраст:\s*(\d+)/u)![1]+' лет'}:{},sourceMessages:[step.quote]};reply.clientCreatedId=result.clientId;}if(result.clientIds)reply.foundClientIds=[...(reply.foundClientIds??[]),...result.clientIds];if(result.clientId){chat.clientId=result.clientId;chat.lastClientIds=[result.clientId];await this.assistant.includeCreatedClient(p,chat.id,result.clientId);}
      }catch(e){if(e instanceof Error&&/Unknown exercise\/client|Compact target outside scope/.test(e.message))needsClarification=true;const record=this.domain.journal.operations[key]??this.domain.journal.operations[key+':plan'],saved=record?.status==='completed'?(record.result as {workout_id?:string}|undefined)?.workout_id:undefined;reply.results.push({action:step.tool,success:false,...(saved?{savedId:saved}:{}),message:saved?'Часть изменений сохранена. Откройте тренировку и проверьте результат; автоматического повтора не было.':localUserError(e)});}
      this.domain.metric?.('command_execution:'+raw.tool,performance.now()-stepStarted);
      // The next side-effect fence or final endpoint checkpoint persists completed steps and progress together.
      if(!this.domain.deferCompleted)await this.domain.durable();
     }
     reply.text=reply.results.every(r=>r.success)?'Результаты команды:':'Команда выполнена частично или требует уточнения. Результат каждого действия указан ниже.';
    }else if(plan.kind==='training'){
     reply.drafts=[];reply.results=[];const unit=quote.credits/plan.targets.length;
     for(const [index,target]of plan.targets.entries()){
      const targetUsageStart=this.usage.length;
      let programValidated=false;
      if(quote.providerMode==='luna'&&this.luna?.financialBlocked){reply.results.push({action:'create_training',clientId:target.clientId,success:false,message:'Luna остановлена из-за неопределённости расходов. Этот клиент не обработан.'});continue;}
      try{
       await this.repository.assertOwned(p,[target.clientId]);await this.assistant.includeCreatedClient(p,chat.id,target.clientId);
       const stored=target.workoutId?this.store.state.workouts.find(w=>w.snapshot.id===target.workoutId&&w.snapshot.trainer_id===p.trainerId):undefined;
       if(target.workoutId&&!stored)throw new AccessDenied();if(stored)await this.assistant.attachStoredDraft(p,chat.id,stored.aiMetadata);
       const before=await this.assistant.snapshot(p,chat.id),current=stored?before.drafts.find(d=>d.id===stored.draftId):before.drafts.find(d=>d.clientId===target.clientId&&d.date===target.date);
       const next=await this.assistant.turn(p,chat.id,current?{kind:'revise',expectedRevision:before.revision,draftIds:[current.id],message:{source:'text',text:target.message}}:{kind:'generate',expectedRevision:before.revision,targets:[{clientId:target.clientId,date:target.date}],message:{source:'text',text:target.message}});
       if(quote.providerMode==='luna')for(const receipt of this.usage.slice(targetUsageStart))await this.luna?.validate(receipt.requestId,true,undefined,quote.operation);
       programValidated=true;
       const changedId=next.changedDraftIds[0],d=this.attention(next.drafts.find(d=>d.id===changedId) as ExplainedDraft);reply.drafts.push(d);
       const previouslySaved=this.store.state.workouts.find(w=>w.draftId===d.id),save=plan.save||(quote.providerMode==='mock'&&!!previouslySaved&&quote.operation!=='discuss'&&!/черновик|предложи|не сохраняй/iu.test(quote.intent.message));
       if(save&&!d.prescriptionReview?.confirmationRequired){const saved=await this.store.saveWorkout(p,`${chat.id}:${id}:${index}`,d,{time:target.time});reply.results.push({action:'create_training',success:true,clientId:d.clientId,draftId:d.id,savedId:saved.snapshot.id,message:previouslySaved?'Изменения тренировки сохранены.':'Тренировка создана.'});
        if(target.time)reply.results.push({action:'schedule_training',success:true,clientId:d.clientId,draftId:d.id,savedId:saved.snapshot.id,message:`Запись на ${d.date} в ${target.time} сохранена.`});
       }else reply.results.push({action:'prepare_training',success:true,clientId:d.clientId,draftId:d.id,requiresConfirmation:save,message:save?'Программа готова; значимые предупреждения требуют подтверждения.':'Программа предложена без сохранения.'});
       charged+=unit;if(quote.providerMode==='luna')for(const receipt of this.usage.slice(targetUsageStart))await this.luna?.credits(receipt.requestId,unit);
      }catch(e){if(e instanceof Error&&/Unknown exercise\/client|Compact target outside scope/.test(e.message))needsClarification=true;if(quote.providerMode==='luna')for(const receipt of this.usage.slice(targetUsageStart)){if(programValidated)await this.luna?.executionFailed(receipt.requestId,e);else await this.luna?.validate(receipt.requestId,false,e,quote.operation);}reply.results.push({action:'create_training',success:false,clientId:target.clientId,message:localUserError(e)});}
     }
     chat.lastClientIds=plan.targets.map(t=>t.clientId);if(plan.targets.length===1){chat.clientId=plan.targets[0].clientId;chat.date=plan.targets[0].date;}
     reply.text=reply.drafts.length>1?'Готовы программы для указанных клиентов.':reply.drafts.length?'Готово.':'Запрос не выполнен.';
     if(reply.drafts.length&&reply.results.some(r=>!r.success))reply.text=reply.results.some(r=>r.success)?'Часть действий выполнена. Ниже указаны результаты каждого действия.':'Программа подготовлена, но не сохранена. Причина указана ниже; новая генерация для сохранения не требуется.';
    }else if(plan.kind==='find'){reply.text=plan.message??'Уточните имя клиента.';reply.foundClientIds=plan.findIds;if(plan.findIds?.length===1){chat.clientId=plan.findIds[0];chat.lastClientIds=plan.findIds;}}
    else{reply.text=plan.message??plan.unsupported.join(' ');if(plan.kind==='conversation')charged=quote.credits;}
    if(plan.unsupported.length){reply.results=[...(reply.results??[]),...plan.unsupported.map(message=>({action:'unsupported',success:false,message}))];if(plan.kind==='training')reply.text+=' Часть действий пока не поддерживается — см. результаты.';}
    chat.pendingMessage=plan.kind==='clarify'||needsClarification?quote.sourceMessage||undefined:undefined;
    chat.revision++;chat.title=chat.title==='Новый диалог'?quote.intent.message.slice(0,45):chat.title;chat.messages.push({id:randomUUID(),role:'user',text:quote.intent.message},reply);
    const result=await this.view(p,chat.id),event={id,operation:quote.operation,credits:charged,outcome:reply.results?.some(r=>!r.success)?reply.results.some(r=>r.success)?'partial':'failed':'accepted',testOnly:true,usageRequestIds:this.usage.slice(usageStart).map(r=>r.requestId)};
    await this.log({type:'credits',...event});if(quote.planningRequestId){const attributed=this.usage.slice(usageStart).reduce((n,r)=>n+(this.luna?.getReceipt(r.requestId)?.testCredits??0),0);await this.luna?.credits(quote.planningRequestId,Math.max(0,charged-attributed));};this.wallet.finish(id,charged);this.creditEvents.push(event);result.credits=this.wallet.snapshot();this.activeOperation=null;
    record.status='completed';record.result=result;return result;
   }catch(e){this.activeOperation=null;const charged=this.wallet.finish(id,false);this.creditEvents.push({id,operation:quote.operation,credits:charged,outcome:'technical_failure',testOnly:true});await this.log({type:'credits',id,operation:quote.operation,credits:charged,outcome:'technical_failure'});throw e;}
  }).catch(e=>{record.status='failed';record.error=localUserError(e);throw e;});this.operations.set(id,record);return record.promise;
 }
 async operation(p:Principal,id:string){const r=this.operations.get(id);if(!r||r.owner!==p.trainerId)throw new AccessDenied();return{status:r.status,result:r.result,error:r.error};}
 async confirmClient(p:Principal,id:string,revision:number,duplicateConfirmed=false){return this.serial(async()=>{
  const c=this.chat(p,id);await this.owned(p,c);const existing=this.store.state.clients.find(row=>row.key===`${id}:client:${revision}`);if(existing&&c.createdClientId===existing.id)return this.view(p,id);
  if(c.revision!==revision||!c.clientPreview)throw Error('Карточка изменилась; проверьте актуальную версию.');if(this.duplicateIds(c.clientPreview).length&&!duplicateConfirmed)throw Error('Клиент с таким именем уже есть. Подтвердите создание отдельной карточки.');
  const preview=structuredClone(c.clientPreview),saved=await this.createClient(p,c,`${id}:client:${revision}`,preview);c.revision++;
  c.messages.push({id:randomUUID(),role:'assistant',text:`Клиент ${saved.row.first_name} создан.`,clientPreview:preview,clientCreatedId:saved.id});return this.view(p,id);
 });}
 async confirmWorkouts(p:Principal,id:string,revision:number,items:Array<{draftId:string;draftRevision:number}>,confirmWarnings=false){return this.serial(async()=>{
  const c=this.chat(p,id);await this.owned(p,c);if(items.length&&items.every(i=>this.store.state.workouts.some(w=>w.draftId===i.draftId&&w.draftRevision===i.draftRevision&&w.snapshot.trainer_id===p.trainerId)))return this.view(p,id);if(c.revision!==revision||!items.length||items.length>10||new Set(items.map(i=>i.draftId)).size!==items.length)throw Error('Диалог изменился; проверьте актуальные программы.');
  const results=await this.persistReviewedDrafts(p,id,items,confirmWarnings);
  c.revision++;c.messages.push({id:randomUUID(),role:'assistant',text:'Результаты сохранения:',results});return this.view(p,id);
 });}
 private async persistReviewedDrafts(p:Principal,id:string,items:Array<{draftId:string;draftRevision:number}>,confirmWarnings:boolean){
  const snapshot=await this.assistant.snapshot(p,id),drafts=items.map(i=>snapshot.drafts.find(d=>d.id===i.draftId&&d.revision===i.draftRevision) as ExplainedDraft|undefined);if(drafts.some(d=>!d))throw new AccessDenied();
  await this.repository.assertOwned(p,drafts.map(d=>d!.clientId));const results:ActionResult[]=[];
  for(const raw of drafts){const d=this.attention(raw!);try{const targetTime=[...this.quotes.values()].filter(q=>q.owner===p.trainerId&&q.intent.conversationId===id).flatMap(q=>q.plan.targets).reverse().find(t=>t.clientId===d.clientId&&t.date===d.date)?.time;
    const saved=await this.store.saveWorkout(p,`${id}:${d.id}:${d.revision}`,d,{confirmedWarnings:confirmWarnings,time:targetTime});results.push({action:'save_training',success:true,clientId:d.clientId,draftId:d.id,savedId:saved.snapshot.id,message:'Тренировка сохранена.'});
   }catch(e){results.push({action:'save_training',success:false,clientId:d.clientId,draftId:d.id,message:localUserError(e)});}}
  return results;
 }
 async confirmWorkout(p:Principal,id:string,revision:number,draftId:string,draftRevision:number){return this.confirmWorkouts(p,id,revision,[{draftId,draftRevision}]);}
 private async workflowTraining(p:Principal,c:Chat,step:ToolStep,key:string,sourceMessage:string,slot?:{id:string;revision:string;time:string|null}){
  const a=step.args,stored=a.workoutId?this.store.state.workouts.find(w=>w.snapshot.id===a.workoutId):undefined,existingDraft=a.draftId?(await this.assistant.snapshot(p,c.id)).drafts.find(d=>d.id===a.draftId):undefined,clientId=stored?.snapshot.client_id??existingDraft?.clientId??a.clientId;
  if(a.draftId&&!existingDraft)throw new AccessDenied();
  if(a.workoutId&&!stored)throw new AccessDenied();await this.repository.assertOwned(p,[clientId]);await this.assistant.includeCreatedClient(p,c.id,clientId);
  if(stored)await this.assistant.attachStoredDraft(p,c.id,stored.aiMetadata);
  const before=await this.assistant.snapshot(p,c.id),current=stored?before.drafts.find(d=>d.id===stored.draftId):existingDraft,date=a.date??stored?.snapshot.scheduled_date??existingDraft?.date??c.date;
  if(a.templateId&&!this.domain!.fixture.templates.some(t=>t.id===a.templateId))throw new AccessDenied();
  let instruction=sourceMessage+'\nТекущая разрешённая цель: '+clientId+'. Уточнение интерпретатора для этой цели (не новые исторические факты): '+a.instruction;if(a.templateId)instruction+='\nИспользуй только разрешённый шаблон '+a.templateId;
  if(a.remainingOnly)instruction+='\nИзменяй только оставшуюся часть. Сохрани значения завершённых позиций неизменными или исключи всё упражнение из нового назначения: сервер сохранит выполненную часть. Защищённые подходы: '+JSON.stringify(stored?.snapshot.workout_exercises.flatMap(e=>e.workout_exercise_sets.filter(s=>s.completed).map(s=>({exerciseId:e.exercise_id,setNumber:s.set_number,weightKg:s.weight==null?null:Number(s.weight)*(e.weight_unit==='lb'?0.45359237:1),reps:e.measurement_type==='time'?null:s.reps,seconds:e.measurement_type==='time'?s.duration_seconds:null}))));
  const start=this.usage.length;let programValidated=false;
  try{
   const next=await this.assistant.turn(p,c.id,current?{kind:'revise',expectedRevision:before.revision,draftIds:[current.id],message:{source:'text',text:instruction}}:{kind:'generate',expectedRevision:before.revision,targets:[{clientId,date}],message:{source:'text',text:instruction}});
   const active=this.activeOperation?this.operations.get(this.activeOperation.id):undefined;if(active)active.phase=a.save?'Проверяю программу перед сохранением':'Проверяю подготовленную программу';
   const d=this.attention(next.drafts.find(d=>d.id===next.changedDraftIds[0]) as ExplainedDraft);this.domain!.journal.reviews??={};this.domain!.journal.reviews[d.id]={revision:d.revision,remainingOnly:a.remainingOnly===true,time:a.time??slot?.time??null,...(slot?{scheduledWorkoutId:slot.id,scheduledRevision:slot.revision}:{})};for(const r of this.usage.slice(start))await this.luna?.validate(r.requestId,true,undefined,step.tool);
   programValidated=true;
   if(a.save&&!d.prescriptionReview?.confirmationRequired){const saved=await this.store.saveWorkout(p,key,d,{time:a.time??slot?.time});for(const r of this.usage.slice(start))await this.luna?.credits(r.requestId,this.wallet.prices[stored?'revise':'generate']??0);return{draft:d,result:{clientId,draftId:d.id,workoutId:saved.snapshot.id,message:stored?'Программа обновлена.':'Тренировка создана.'}};}
   return{draft:d,result:{clientId,draftId:d.id,message:a.save?'Программа подготовлена; проверьте значимые предупреждения.':'Программа предложена без сохранения.',requiresConfirmation:!!a.save}};
  }catch(e){for(const r of this.usage.slice(start)){if(programValidated)await this.luna?.executionFailed(r.requestId,e);else await this.luna?.validate(r.requestId,false,e,step.tool);}throw e;}
 }
 async checkpoint():Promise<MvpCheckpoint>{const p={trainerId:this.trainerId,subject:'checkpoint'};return structuredClone({version:1,instanceId:this.instanceId,store:this.domain?{version:1,clients:[],workouts:this.store.state.workouts.filter(w=>!w.draftId.startsWith('stored-'))}:this.store.state,wallet:this.wallet.exportState(),mode:this.mode,providerRevision:this.providerRevision,chats:[...this.chats],quotes:[...this.quotes],operations:[...this.operations].map(([id,{promise,...r}])=>{void promise;return[id,r];}),planning:[...this.planning].map(([id,{promise,...r}])=>{void promise;return[id,r];}),usage:this.usage,creditEvents:this.creditEvents,sessions:await Promise.all([...this.chats.keys()].map(async id=>({snapshot:await this.assistant.snapshot(p,id),versions:await this.assistant.versions(p,id)})))} as MvpCheckpoint);}
 private async hydrate(c:MvpCheckpoint,recoverInterrupted:boolean){if(c.version!==1||c.chats.some(([,v])=>v.owner!==this.trainerId))throw new AccessDenied();this.instanceId=c.instanceId;this.mode=c.mode;this.providerRevision=c.providerRevision;this.wallet.importState(c.wallet);for(const [id,v]of c.chats)this.chats.set(id,v);for(const [id,v]of c.quotes)this.quotes.set(id,v);
  for(const s of c.sessions)await this.assistant.restore({trainerId:this.trainerId,subject:'checkpoint'},s.snapshot,s.versions);
  for(const [id,r]of c.operations){const interrupted=r.status==='pending'&&recoverInterrupted;if(interrupted)this.wallet.finish(id,false);const error=interrupted?'Запрос был прерван. Проверьте диагностику; автоматическое повторение запрещено.':r.error;this.operations.set(id,{...r,status:interrupted?'failed':r.status,error,promise:r.status==='completed'?Promise.resolve(r.result):Promise.resolve().then(()=>{throw Error(error);})});this.operations.get(id)!.promise.catch(()=>undefined);}
  for(const [id,r]of c.planning){const interrupted=r.status==='pending'&&recoverInterrupted,error=interrupted?'Разбор команды прерван. Проверьте диагностику; автоматическое повторение запрещено.':r.error;const promise=r.status==='completed'&&r.quote?Promise.resolve(r.quote):Promise.resolve().then(()=>{throw Error(error);});promise.catch(()=>undefined);this.planning.set(id,{...r,status:interrupted?'failed':r.status,error,promise});}
  this.usage.push(...c.usage);this.creditEvents.push(...c.creditEvents);
 }
}
export interface MvpCheckpoint {version:1;instanceId:string;store:LocalMvpStore['state'];wallet:ReturnType<TestCreditWallet['exportState']>;mode:'mock'|'luna';providerRevision:number;chats:Array<[string,Chat]>;quotes:Array<[string,Quote]>;operations:Array<[string,Omit<OperationRecord,'promise'>]>;planning:Array<[string,{owner:string;signature:string;status:'pending'|'completed'|'failed';phase?:string;quote?:Quote&{priceConfigured:boolean};error?:string}]>;usage:UsageRecord[];creditEvents:unknown[];sessions:Array<{snapshot:Awaited<ReturnType<SecureAssistantService['snapshot']>>;versions:Awaited<ReturnType<SecureAssistantService['versions']>>}>}
