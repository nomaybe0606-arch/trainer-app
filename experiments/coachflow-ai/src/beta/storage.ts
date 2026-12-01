import type {LunaStorage} from '../mvp/luna/storage.ts';
import {LUNA_TEST_POLICY} from '../mvp/luna/runtime.ts';
import type {LunaReceipt} from '../mvp/luna/runtime.ts';
import type {MvpCheckpoint} from '../mvp/service.ts';
import type {DomainState} from './domain.ts';
export interface BetaState {version:1;featureDisabled?:boolean;app:MvpCheckpoint|null;wallet?:MvpCheckpoint['wallet'];fieldApp?:MvpCheckpoint;domain?:DomainState;authorization:{ownerApproved:boolean;planHash:string;policy:unknown}|null;budget:{ceilingMicros:number;entries:Array<{id:string;reservedMicros:number;status:'reserved'|'completed'|'uncertain';at:string}>};artifacts:Record<string,unknown>;receipts:LunaReceipt[]}
export const initialBetaState=():BetaState=>({version:1,app:null,authorization:null,budget:{ceilingMicros:50e6,entries:[]},artifacts:{},receipts:[]});
/** The supplied flush must be a fenced, durable database commit; never a filesystem write. */
export class BetaLunaStorage implements LunaStorage {
 readonly state:BetaState;readonly flush:()=>Promise<void>;
 constructor(state:BetaState,flush:()=>Promise<void>){if(state.version!==1||state.budget.ceilingMicros!==50e6||!Array.isArray(state.budget.entries)||state.budget.entries.some(e=>typeof e.id!=='string'||!Number.isSafeInteger(e.reservedMicros)||e.reservedMicros<=0||!['reserved','completed','uncertain'].includes(e.status))||new Set(state.budget.entries.map(e=>e.id)).size!==state.budget.entries.length||state.budget.entries.reduce((n,e)=>n+e.reservedMicros,0)>50e6)throw Error('Invalid beta state');this.state=state;this.flush=flush;}
 async authorization(){return structuredClone(this.state.authorization);}
 async snapshot(){const b=structuredClone(this.state.budget);return{...b,usedMicros:b.entries.reduce((n,e)=>n+e.reservedMicros,0)};}
 async reserve(id:string,micros:number){const b=await this.snapshot(),overage=id.endsWith(':overage');if(!Number.isSafeInteger(micros)||micros<=0||b.entries.some(e=>e.id===id)||b.usedMicros+micros>b.ceilingMicros||!overage&&(b.entries.some(e=>e.status!=='completed')||b.entries.filter(e=>!e.id.endsWith(':overage')).length>=LUNA_TEST_POLICY.maxRequests)||overage&&!b.entries.some(e=>e.id===id.slice(0,-8)&&e.status==='reserved'))throw Error('Beta financial limit/replay rejected');this.state.budget.entries.push({id,reservedMicros:micros,status:'reserved',at:new Date().toISOString()});await this.flush();}
 async mark(id:string,status:'completed'|'uncertain'){const entry=this.state.budget.entries.find(e=>e.id===id);if(!entry)throw Error('Unknown reservation');entry.status=status;await this.flush();}
 async save(name:string,value:unknown){this.state.artifacts[name]=structuredClone(value);await this.flush();}
 async append(receipt:LunaReceipt){this.state.receipts.push(structuredClone(receipt));await this.flush();}
 async batch(artifacts:Record<string,unknown>,receipt:LunaReceipt){for(const [k,v]of Object.entries(artifacts))this.state.artifacts[k]=structuredClone(v);this.state.receipts.push(structuredClone(receipt));await this.flush();}
 async receipts(){return structuredClone(this.state.receipts);}
}
