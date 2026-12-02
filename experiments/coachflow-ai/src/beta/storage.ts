import type {LunaStorage} from '../mvp/luna/storage.ts';
import {LUNA_TEST_POLICY,stableJson} from '../mvp/luna/runtime.ts';
import type {LunaReceipt} from '../mvp/luna/runtime.ts';
import type {MvpCheckpoint} from '../mvp/service.ts';
import type {DomainState} from './domain.ts';
export interface BetaState {version:1;featureDisabled?:boolean;app:MvpCheckpoint|null;wallet?:MvpCheckpoint['wallet'];fieldApp?:MvpCheckpoint;domain?:DomainState;authorization:{ownerApproved:boolean;planHash:string;policy:unknown}|null;budget:{ceilingMicros:number;entries:Array<{id:string;reservedMicros:number;status:'reserved'|'completed'|'uncertain';at:string}>};artifacts:Record<string,unknown>;receipts:LunaReceipt[]}
export const initialBetaState=():BetaState=>({version:1,app:null,authorization:null,budget:{ceilingMicros:LUNA_TEST_POLICY.budgetRub*1e6,entries:[]},artifacts:{},receipts:[]});
/** The supplied flush must be a fenced, durable database commit; never a filesystem write. */
export class BetaLunaStorage implements LunaStorage {
 readonly state:BetaState;readonly flush:()=>Promise<void>;readonly options:{deferNonCritical?:boolean};
 constructor(state:BetaState,flush:()=>Promise<void>,options:{deferNonCritical?:boolean}={}){if(state.version!==1||![50e6,LUNA_TEST_POLICY.budgetRub*1e6].includes(state.budget.ceilingMicros)||!Array.isArray(state.budget.entries)||state.budget.entries.some(e=>typeof e.id!=='string'||!Number.isSafeInteger(e.reservedMicros)||e.reservedMicros<=0||!['reserved','completed','uncertain'].includes(e.status))||new Set(state.budget.entries.map(e=>e.id)).size!==state.budget.entries.length||state.budget.entries.reduce((n,e)=>n+e.reservedMicros,0)>state.budget.ceilingMicros)throw Error('Invalid beta state');this.state=state;this.flush=flush;this.options=options;}
 async authorization(){return structuredClone(this.state.authorization);}
 async snapshot(){const b=structuredClone(this.state.budget);return{...b,usedMicros:b.entries.reduce((n,e)=>n+e.reservedMicros,0)};}
 async reserve(id:string,micros:number){const b=await this.snapshot(),overage=id.endsWith(':overage');if(!Number.isSafeInteger(micros)||micros<=0||b.entries.some(e=>e.id===id)||b.usedMicros+micros>b.ceilingMicros||!overage&&(b.entries.some(e=>e.status!=='completed')||b.entries.filter(e=>!e.id.endsWith(':overage')).length>=LUNA_TEST_POLICY.maxRequests)||overage&&!b.entries.some(e=>e.id===id.slice(0,-8)&&e.status==='reserved'))throw Error('Beta financial limit/replay rejected');this.state.budget.entries.push({id,reservedMicros:micros,status:'reserved',at:new Date().toISOString()});await this.flush();}
 async mark(id:string,status:'completed'|'uncertain'){const entry=this.state.budget.entries.find(e=>e.id===id);if(!entry)throw Error('Unknown reservation');entry.status=status;await this.flush();}
 async save(name:string,value:unknown){this.state.artifacts[name]=structuredClone(value);await this.flush();}
 async append(receipt:LunaReceipt){this.state.receipts.push(structuredClone(receipt));await this.flush();}
 async batch(artifacts:Record<string,unknown>,receipt:LunaReceipt){for(const [k,v]of Object.entries(artifacts))this.state.artifacts[k]=structuredClone(v);this.state.receipts.push(structuredClone(receipt));await this.flush();}
 async receipts(){return structuredClone(this.state.receipts);}
 async begin(id:string,micros:number,artifacts:Record<string,unknown>){for(const [k,v]of Object.entries(artifacts))this.state.artifacts[k]=structuredClone(v);await this.reserve(id,micros);}
 async settle(id:string,receipt:LunaReceipt,artifacts:Record<string,unknown>){
  const entry=this.state.budget.entries.find(e=>e.id===id);if(!entry||entry.status!=='reserved'||!receipt.financialKnown||receipt.estimatedCost===null||receipt.estimatedCost*1e6>entry.reservedMicros)throw Error('Atomic settlement requires known bounded usage');
  entry.status='completed';try{await this.batch(artifacts,receipt);}catch(e){entry.status='reserved';throw e;}
 }
 async deferBatch(artifacts:Record<string,unknown>,receipt:LunaReceipt){if(!this.options.deferNonCritical){await this.batch(artifacts,receipt);return;}for(const [k,v]of Object.entries(artifacts))this.state.artifacts[k]=structuredClone(v);this.state.receipts.push(structuredClone(receipt));}
}

/** Explicit owner-authorized same-session amendment. Caller must hold the durable fenced lease.
 * Never called by bootstrap/runtime; existing reservations and uncertain records are immutable. */
export function extendApprovedBetaBudget(state:BetaState,previousApprovalSha256:string,approvalSha256:string,at:string){
 new BetaLunaStorage(state,async()=>{throw Error('Pure amendment must not flush');});
 const prior=state.authorization,policy=prior?.policy as Record<string,unknown>|undefined;
 if(!prior?.ownerApproved||prior.planHash!==previousApprovalSha256||!/^[a-f0-9]{64}$/.test(approvalSha256)||approvalSha256===previousApprovalSha256||!policy||policy.budgetRub!==50||policy.maxRequests!==25||state.budget.ceilingMicros!==50e6||!Number.isFinite(Date.parse(at)))throw Error('Unexpected financial amendment source');
 const unchanged=(p:Record<string,unknown>)=>Object.fromEntries(Object.entries(p).filter(([k])=>!['version','budgetRub','maxRequests'].includes(k)));
 if(stableJson(unchanged(policy))!==stableJson(unchanged(LUNA_TEST_POLICY))||LUNA_TEST_POLICY.budgetRub!==100||LUNA_TEST_POLICY.maxRequests!==75||LUNA_TEST_POLICY.requestReserveRub!==2)throw Error('Unapproved additional policy changes');
 const artifact='activation/budget-100-'+approvalSha256+'.json';if(state.artifacts[artifact])throw Error('Financial amendment already recorded');
 state.artifacts[artifact]={at,ownerApproved:true,previousAuthorization:structuredClone(prior),previousCeilingMicros:state.budget.ceilingMicros,approvalSha256,policy:structuredClone(LUNA_TEST_POLICY),retainsExistingSession:true,paidCallsByAgent:0};
 state.authorization={...prior,planHash:approvalSha256,policy:structuredClone(LUNA_TEST_POLICY)};state.budget.ceilingMicros=LUNA_TEST_POLICY.budgetRub*1e6;
 return artifact;
}
