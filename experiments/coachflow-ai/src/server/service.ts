import {scopedDialogue,preferenceView} from '../beta/contextPlan.ts';
import { timingSafeEqual,createHash } from 'node:crypto';
import type { AiProvider, CoachTurn, FixtureData, UsageRecord, WorkoutDraft, ProviderRequest } from '../contracts.ts';
import { LocalAssistant } from '../assistant.ts';
import { MockProvider } from '../mockProvider.ts';
import { UsageLedger } from '../accounting.ts';
import { LayeredContextBuilder, SERVER_SYSTEM } from './context.ts';
import { materializeProgram,PROGRAM_SCHEMA } from './program.ts';
import type { ProgramCandidate } from './program.ts';
import { EXPLAINED_SCHEMA, EXPLAINED_SYSTEM, materializeExplainedProgram, mockExplainedCandidate } from './programV3.ts';
import { AccessDenied, EmptyClientPreferences, MemoryProgramHistory } from './ports.ts';
import type { Authenticator,ClientPreferenceRepository,Principal,ProgramHistoryRepository,SyntheticRepository,UsageReceiptRepository } from './ports.ts';
import { COMPACT_SCHEMA, COMPACT_SYSTEM, materializeCompact, programContext } from './compactProgram.ts';
import type {Conversation} from '../assistant.ts';
import type {ProgramVersion} from './ports.ts';

export class LocalBearerAuthenticator implements Authenticator {
  #hash:Buffer;
  constructor(token:string){if(token.length<32||/[\r\n]/.test(token))throw Error('Configure a local access token of at least 32 characters');this.#hash=createHash('sha256').update(token).digest();}
  async authenticate(value:string|undefined):Promise<Principal>{
    const token=value?.startsWith('Bearer ')?value.slice(7):'';
    if(!timingSafeEqual(createHash('sha256').update(token).digest(),this.#hash))throw new AccessDenied();
    return{trainerId:'demo-trainer',subject:'local-synthetic-session'};
  }
}
export class ProgramMockProvider implements AiProvider {
  readonly id='mock' as const; readonly model:string;
  constructor(version:'v2'|'v3'='v2'){this.model=`mock-program-${version}`;}
  async generate(request: Parameters<AiProvider['generate']>[0],options:Parameters<AiProvider['generate']>[1]) {
    const r=await new MockProvider(this.model).generate(request,options);
    const output=r.output as {schemaVersion:string;drafts:Array<{exercises:Array<Record<string,unknown>>}>};
    output.schemaVersion='coachflow.ai/v2';
    for(const d of output.drafts)for(const e of d.exercises)Object.assign(e,{variationValue:null,targetRir:3,
      recommendationReasons:[e.reasonCode==='first_exposure'?'load_selection_by_rir':'history_baseline'],warnings:[],missingData:[],sourceIds:[]});
    const version=(request.responseContract.properties as {schemaVersion?:{const?:string}})?.schemaVersion?.const;
    return{...r,model:this.model,output:version==='coachflow.ai/v3'?mockExplainedCandidate(output as unknown as ProgramCandidate,request):output,finishReason:'stop'};
  }
}
export interface ServiceDependencies {
  data:SyntheticRepository;provider:AiProvider;context?:LayeredContextBuilder;history?:ProgramHistoryRepository;
  usage?:UsageReceiptRepository;preferences?:ClientPreferenceRepository;ledgerFactory?:()=>UsageLedger;
  contractVersion?:'v2'|'v3'|'compact';
  explanationPolicy?:'strict'|'quarantine';
  metric?:(stage:string,ms:number)=>void;
  validateProgram?:(drafts:WorkoutDraft[],request:ProviderRequest)=>void;
}
export class SecureAssistantService {
  private readonly sessions=new Map<string,{owner:string;assistant:LocalAssistant;data:FixtureData}>();
  private readonly queues=new Map<string,Promise<unknown>>();
  readonly dependencies:ServiceDependencies;
  readonly history:ProgramHistoryRepository;
  constructor(d:ServiceDependencies){this.dependencies=d;this.history=d.history??new MemoryProgramHistory();}
  private session(p:Principal,id:string){const s=this.sessions.get(id);if(!s||s.owner!==p.trainerId)throw new AccessDenied();return s;}
  async create(p:Principal){
    const data:FixtureData=await this.dependencies.data.fixture(p);
    const context=this.dependencies.context??new LayeredContextBuilder();
    let conversationId='';
    const assistant=new LocalAssistant(data,this.dependencies.provider,this.dependencies.ledgerFactory?.()??new UsageLedger(),{
      systemPolicy:this.dependencies.contractVersion==='compact'?COMPACT_SYSTEM:this.dependencies.contractVersion==='v3'?EXPLAINED_SYSTEM:SERVER_SYSTEM,
      responseSchema:this.dependencies.contractVersion==='compact'?COMPACT_SCHEMA:this.dependencies.contractVersion==='v3'?EXPLAINED_SCHEMA:PROGRAM_SCHEMA,
      materialize:(output,request)=>{const started=performance.now();try{const options={explanationPolicy:this.dependencies.explanationPolicy};const drafts=this.dependencies.contractVersion==='compact'?materializeCompact(output,request,options):this.dependencies.contractVersion==='v3'?materializeExplainedProgram(output,request,options):materializeProgram(output,request);this.dependencies.validateProgram?.(drafts,request);return drafts;}finally{this.dependencies.metric?.('program_validation',performance.now()-started);}},
      contextBlocks:async request=>{const started=performance.now();
        const ids=request.targets.map(t=>t.clientId);await this.dependencies.data.assertOwned(p,ids);
        // These ports are called at each turn, so future server implementations can refresh/revoke access.
        const [clients,history,catalog,preferences]=await Promise.all([
          this.dependencies.data.clients(p,ids),this.dependencies.data.history(p,ids),this.dependencies.data.catalog(p),
          (this.dependencies.preferences??new EmptyClientPreferences()).load(p,ids)]);
        if(!preferences.version||preferences.available&&(preferences.ownerTrainerId!==p.trainerId||preferences.preferences.some(v=>!ids.includes(v.clientId)))
          ||!preferences.available&&preferences.preferences.length)throw new AccessDenied();
        if(JSON.stringify(clients)!==JSON.stringify(data.clients.filter(c=>ids.includes(c.id)))
          ||JSON.stringify(history)!==JSON.stringify(data.history.filter(w=>ids.includes(w.clientId)))||JSON.stringify(catalog)!==JSON.stringify(data.catalog))throw Error('Synthetic snapshot changed; reopen conversation');
        const view=request.context.source==='authorized'?{...request,dialogue:scopedDialogue(request.dialogue,request.message.text,request.targets)}:request;const blocks=await context.build({trainerId:p.trainerId,clientIds:ids},view);
        const client=blocks.find(b=>b.kind==='client')!;
        client.content={context:this.dependencies.contractVersion==='compact'&&request.context.source==='authorized'?programContext(request):client.content,preferences:request.context.source==='authorized'?preferenceView(preferences,request.context):preferences};
        if(this.dependencies.contractVersion==='compact'&&request.context.source==='authorized')client.version+='+provider-view/v1';
        client.sha256=createHash('sha256').update(JSON.stringify({kind:client.kind,version:client.version,source:client.source,
          available:client.available,content:client.content,references:client.references})).digest('hex');
        this.dependencies.metric?.('program_context',performance.now()-started);return blocks;
      },
      beforeApply:async request=>{await this.dependencies.data.assertOwned(p,request.targets.map(t=>t.clientId));},
      usageReceipt:async receipt=>{await this.dependencies.usage?.append({...receipt,trainerId:p.trainerId,conversationId});},
      onApply:async(before,after,request)=>this.history.append({trainerId:p.trainerId,conversationId:before.id,expectedRevision:before.revision,
        actor:'ai',requestId:request.requestId,before,after,contextVersions:(request.contextBlocks??[]).map(({kind,version,source,sha256})=>({kind,version,source,sha256}))}),
    });
    const conversation=assistant.createConversation();conversationId=conversation.id;this.sessions.set(conversation.id,{owner:p.trainerId,assistant,data});return conversation;
  }
  async attachStoredDraft(p:Principal,id:string,draft:WorkoutDraft){
    await this.dependencies.data.assertOwned(p,[draft.clientId]);await this.includeCreatedClient(p,id,draft.clientId);
    this.session(p,id).assistant.includeStoredDraft(id,draft);
  }
  async restore(p:Principal,conversation:Conversation,versions:ProgramVersion[]){await this.dependencies.data.assertOwned(p,conversation.drafts.map(d=>d.clientId));const fresh=await this.create(p),s=this.session(p,fresh.id);this.sessions.delete(fresh.id);s.assistant.restoreConversation(conversation);this.sessions.set(conversation.id,s);for(const version of versions){if(version.trainerId!==p.trainerId||version.conversationId!==conversation.id)throw new AccessDenied();await this.history.append(version);}}
  async includeCreatedClient(p:Principal,id:string,clientId:string){
    const s=this.session(p,id);await this.dependencies.data.assertOwned(p,[clientId]);
    const [client]=await this.dependencies.data.clients(p,[clientId]);if(!client)throw new AccessDenied();
    if(!s.data.clients.some(c=>c.id===clientId)){s.assistant.includeSyntheticClient(client);s.data.clients.push(structuredClone(client));}
  }
  async snapshot(p:Principal,id:string){const s=this.session(p,id),snapshot=s.assistant.snapshot(id);await this.dependencies.data.assertOwned(p,snapshot.drafts.map(d=>d.clientId));return snapshot;}
  async turn(p:Principal,id:string,turn:CoachTurn){
    this.session(p,id);
    const previous=this.queues.get(id)??Promise.resolve();
    const next=previous.catch(()=>undefined).then(async()=>{
      const s=this.session(p,id),snapshot=s.assistant.snapshot(id);
      const keys=turn.kind==='generate'?['kind','expectedRevision','message','targets']:['kind','expectedRevision','message','draftIds'];
      if(!turn||Object.keys(turn).length!==keys.length||keys.some(k=>!Object.hasOwn(turn,k)))throw Error('Invalid turn fields');
      const ids=turn.kind==='generate'?turn.targets.map(t=>t.clientId):turn.draftIds.map(d=>{
        const draft=snapshot.drafts.find(v=>v.id===d);if(!draft)throw new AccessDenied();return draft.clientId;
      });
      await this.dependencies.data.assertOwned(p,ids);
      const current=await this.dependencies.data.fixture(p);
      if(current.source==='authorized'){s.assistant.refreshAuthorized(current);s.data.clients=current.clients;s.data.history=current.history;s.data.catalog=current.catalog;s.data.templates=current.templates;s.data.asOf=current.asOf;}
      return s.assistant.turn(id,turn);
    });
    this.queues.set(id,next);try{return await next;}finally{if(this.queues.get(id)===next)this.queues.delete(id);}
  }
  async versions(p:Principal,id:string){await this.snapshot(p,id);return this.history.read(p,id);}
  usage(p:Principal,id:string):UsageRecord[]{return this.session(p,id).assistant.ledger.list();}
}
