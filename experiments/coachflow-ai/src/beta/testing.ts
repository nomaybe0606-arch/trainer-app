import type {BetaDatabase,BetaRow} from './server.ts';
import type {BetaState} from './storage.ts';
/** Test fixture only; production uses SupabaseBetaDatabase RPCs, never this class. */
export class MemoryBetaDatabase implements BetaDatabase {
 rows=new Map<string,BetaRow>();locks=new Map<string,string>();reads=0;writes=0;
 async read(id:string){this.reads++;return structuredClone(this.rows.get(id)??null);}
 async acquire(id:string,token:string){this.writes++;if(this.locks.has(id))throw Error('locked');this.locks.set(id,token);const row=this.rows.get(id)??{trainer_id:id,revision:0,payload:null};this.rows.set(id,row);return structuredClone(row);}
 async commit(id:string,token:string,revision:number,state:BetaState,release:boolean){const row=this.rows.get(id);if(!row||this.locks.get(id)!==token||revision!==row.revision)throw Error('fence');const payload=JSON.parse(JSON.stringify(state,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));this.rows.set(id,{trainer_id:id,revision:revision+1,payload});if(release)this.locks.delete(id);return revision+1;}
}
