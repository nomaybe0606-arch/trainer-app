import type { CatalogExercise, DemoClient, FixtureData, HistoryWorkout, UsageRecord } from '../contracts.ts';
import type { Conversation } from '../assistant.ts';
import type { TokenUsage } from '../contracts.ts';
import { createFixtures } from '../fixtures.ts';
import { validateFixture } from '../context.ts';

export interface Principal { trainerId:string; subject:string }
export interface Authenticator { authenticate(authorization:string|undefined):Promise<Principal> }
export interface ClientRepository { assertOwned(principal:Principal,clientIds:readonly string[]):Promise<void>; clients(principal:Principal,ids:readonly string[]):Promise<DemoClient[]> }
export interface HistoryRepository { history(principal:Principal,ids:readonly string[]):Promise<HistoryWorkout[]> }
export interface CatalogRepository { catalog(principal:Principal):Promise<CatalogExercise[]> }
export interface SyntheticRepository extends ClientRepository,HistoryRepository,CatalogRepository { fixture(principal:Principal):Promise<FixtureData> }
export class AccessDenied extends Error { constructor(){super('Access denied');} }
export class SyntheticTrainingRepository implements SyntheticRepository {
  private data:FixtureData;
  readonly revoked = new Set<string>();
  constructor(data=createFixtures()){this.data=structuredClone(data);}
  replaceAuthorized(data:FixtureData){if(data.source!=='authorized'||data.trainerId!==this.data.trainerId)throw new AccessDenied();validateFixture(data);this.data=structuredClone(data);}
  async assertOwned(principal:Principal,ids:readonly string[]) {
    if(principal.trainerId!==this.data.trainerId||ids.some(id=>this.revoked.has(id)||!this.data.clients.some(c=>c.id===id)))throw new AccessDenied();
  }
  async clients(p:Principal,ids:readonly string[]){await this.assertOwned(p,ids);return structuredClone(this.data.clients.filter(c=>ids.includes(c.id)));}
  async history(p:Principal,ids:readonly string[]){await this.assertOwned(p,ids);return structuredClone(this.data.history.filter(w=>ids.includes(w.clientId)));}
  async catalog(p:Principal){await this.assertOwned(p,[]);return structuredClone(this.data.catalog);}
  async fixture(p:Principal){await this.assertOwned(p,[]);return structuredClone(this.data);}
  async addSyntheticClient(p:Principal,client:DemoClient){
    await this.assertOwned(p,[]);validateFixture({...this.data,clients:[...this.data.clients,client]});
    this.data.clients.push(structuredClone(client));
  }
}
export interface UsageReceiptRepository { append(receipt:Readonly<UsageRecord>):Promise<void> }
export interface ProgramVersion {
  trainerId:string;conversationId:string;expectedRevision:number;actor:'ai'|'coach';requestId:string;
  before:Conversation;after:Conversation;contextVersions:Array<{kind:string;version:string;source:string;sha256:string}>;
}
export interface ProgramHistoryRepository { append(version:ProgramVersion):Promise<void>; read(p:Principal,conversationId:string):Promise<ProgramVersion[]> }
export class MemoryProgramHistory implements ProgramHistoryRepository {
  private readonly records:ProgramVersion[]=[];
  async append(v:ProgramVersion) {
    const previous=this.records.filter(r=>r.conversationId===v.conversationId).at(-1);
    if(previous&&previous.trainerId!==v.trainerId||(previous?.after.revision??0)!==v.expectedRevision
      ||v.before.revision!==v.expectedRevision||v.after.revision!==v.expectedRevision+1)throw Error('Version archive conflict');
    this.records.push(structuredClone(v));
  }
  async read(p:Principal,id:string){const rows=this.records.filter(r=>r.conversationId===id);if(rows.some(r=>r.trainerId!==p.trainerId))throw new AccessDenied();return structuredClone(rows);}
}
export interface EmbeddingProvider {
  readonly model:string;readonly dimensions:number;
  embed(texts:readonly string[],options:{signal?:AbortSignal}):Promise<{vectors:number[][];usage:TokenUsage}>;
}
export interface ClientPreferenceRepository { load(p:Principal,clientIds:readonly string[]):Promise<{
  version:string;available:boolean;ownerTrainerId:string|null;preferences:Array<{clientId:string;values:unknown}>;
}> }
export class EmptyClientPreferences implements ClientPreferenceRepository {
  async load(){return{version:'empty/v1',available:false,ownerTrainerId:null,preferences:[]};}
}
export interface MethodologyRuleCandidate { trainerId:string;scope:'trainer'|'client';clientId:string|null;sourceVersionIds:string[];status:'pending';rule:unknown }
export interface MethodologyCandidateBuilder { propose(p:Principal,versions:readonly ProgramVersion[]):Promise<MethodologyRuleCandidate[]> }
// No candidate generation, RAG queries, embeddings or automatic learning is invoked in this stage.
