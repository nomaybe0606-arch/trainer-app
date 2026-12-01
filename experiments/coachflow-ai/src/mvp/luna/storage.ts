import type {LunaReceipt} from './runtime.ts';
/** A durable server implementation must persist reserve BEFORE the HTTP POST. */
export interface LunaStorage {
 authorization():Promise<{ownerApproved:boolean;planHash:string;policy:unknown}|null>;
 snapshot():Promise<{ceilingMicros:number;usedMicros:number;entries:Array<{id:string;reservedMicros:number;status:'reserved'|'completed'|'uncertain';at:string}>}>;
 reserve(id:string,micros:number):Promise<void>;
 mark(id:string,status:'completed'|'uncertain'):Promise<void>;
 save(name:string,value:unknown):Promise<void>;
 append(receipt:LunaReceipt):Promise<void>;
 batch?(artifacts:Record<string,unknown>,receipt:LunaReceipt):Promise<void>;
 receipts():Promise<LunaReceipt[]>;
}
