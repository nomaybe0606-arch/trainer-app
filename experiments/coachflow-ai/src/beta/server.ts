import type {IncomingMessage,ServerResponse} from 'node:http';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {LocalMvp} from '../mvp/service.ts';
import {MvpLunaRuntime,manualProposal} from '../mvp/luna/runtime.ts';
import {localUserError} from '../mvp/errors.ts';
import {assertBetaOwner,betaEnabled,assertSyntheticScreen} from './access.ts';
import type {VerifiedBetaUser} from './access.ts';
import {BetaLunaStorage,initialBetaState} from './storage.ts';
import type {BetaState} from './storage.ts';
export interface BetaRow {trainer_id:string;revision:number;payload:BetaState|null}
export interface BetaDatabase {read(owner:string):Promise<BetaRow|null>;acquire(owner:string,token:string):Promise<BetaRow>;commit(owner:string,token:string,revision:number,state:BetaState,release:boolean):Promise<number>}
export interface BetaDependencies {env:Readonly<Record<string,string|undefined>>;verify(token:string):Promise<VerifiedBetaUser|null>;database:BetaDatabase;fetch?:typeof fetch;onRejected?:(error:unknown)=>void;allowMockForTests?:boolean}
const principal={trainerId:'demo-trainer',subject:'authenticated-isolated-synthetic-beta'};
let executionReported=false;
function keys(v:object,allowed:string[]){if(!v||Array.isArray(v)||Object.keys(v).some(k=>!allowed.includes(k)))throw Error('Invalid operation fields');}
async function parse(req:IncomingMessage){let text='';for await(const part of req){text+=part.toString();if(Buffer.byteLength(text)>40000)throw Error('Request too large');}const b=JSON.parse(text||'{}');if(!b||typeof b!=='object'||Array.isArray(b))throw Error('Invalid body');return b;}
/** Same-origin authenticated server endpoint. Never accepts an owner/principal or provider URL from the browser. */
export function betaHandler(d:BetaDependencies){return async(req:IncomingMessage,res:ServerResponse)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');const respond=(status:number,value:unknown)=>{res.statusCode=status;res.end(JSON.stringify(value));};
 let flush:((release?:boolean)=>Promise<void>)|undefined;
 try{
  if(!betaEnabled(d.env)){respond(200,{enabled:false});return;}
  const bearer=req.headers.authorization;if(!bearer?.startsWith('Bearer ')||bearer.length>12000){respond(401,{error:'Войдите в CoachFlow.'});return;}
  let owner:string;try{owner=assertBetaOwner(await d.verify(bearer.slice(7)),d.env).userId;}catch{respond(404,{enabled:false});return;}
  const origin=d.env.AI_BETA_ALLOWED_ORIGIN;if(!origin||req.headers.origin&&req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site'){respond(403,{error:'Доступ запрещён.'});return;}
  const url=new URL(req.url??'/',origin),path=url.searchParams.get('path')??'status';if(!/^[a-zA-Z0-9/-]{1,180}$/.test(path))throw Error('Invalid route');
  const writing=req.method==='POST';if(!writing&&req.method!=='GET')throw Error('Method not allowed');
  if(writing&&(req.headers.origin!==origin||!String(req.headers['content-type']).startsWith('application/json')))throw Error('Same-origin JSON required');
  const body=writing?await parse(req):{};
  const token=randomUUID();let row=writing?await d.database.acquire(owner,token):await d.database.read(owner),initializing=false;
  if(!writing&&path==='bootstrap'&&!row?.payload){row=await d.database.acquire(owner,token);initializing=true;}
  if(row&&row.trainer_id!==owner)throw Error('Stored owner mismatch');
  const state=row?.payload??initialBetaState();if(state.version!==1)throw Error('Unsupported state');let revision=row?.revision??0;
  flush=async(release=false)=>{if(!writing&&!initializing)throw Error('Read-only request');if(app)state.app=await app.checkpoint();revision=await d.database.commit(owner,token,revision,state,release);};
  const storage=new BetaLunaStorage(state,()=>flush!());
  // Two independent paid gates: owner approval in durable state + server flags/current plan.
  const paid=d.env.AI_BETA_PAID_ENABLED==='true';
  const luna=new MvpLunaRuntime({...d.env,LOCAL_AI_ENABLE_PAID:paid?'true':'false',LOCAL_AI_APPROVED_PLAN_SHA256:paid?d.env.AI_BETA_APPROVED_PLAN_SHA256:undefined,LOCAL_AI_APPROVED_EXECUTION_SHA256:d.env.AI_BETA_EXECUTION_PLAN_SHA256},{storage,fetch:d.fetch});
  const app=await LocalMvp.create({luna,checkpoint:state.app??undefined,testTopUp:0,recoverInterrupted:writing});
  if(!d.allowMockForTests)await app.selectProvider(principal,'luna');
  let result:unknown;
  if(path==='status'&&!writing)result={enabled:true,syntheticOnly:true,paidEnabled:(await luna.status()).ready,storageRequired:true,planHash:manualProposal().planHash};
  else if(path==='bootstrap'&&!writing)result={...await app.bootstrap(principal),csrf:'bearer-auth',beta:true};
  else if(path==='conversations'&&writing){keys(body,[]);result=await app.createChat(principal);}
  else if(path==='provider'&&writing){if(!d.allowMockForTests)throw Error('Unsupported action');keys(body,['provider']);if(!['mock','luna'].includes(body.provider))throw Error('Unknown provider');result={...await app.selectProvider(principal,body.provider),csrf:'bearer-auth',beta:true};}
  else if(path==='quote'&&writing){keys(body,['conversationId','expectedRevision','message','clientId','date','context','planningId','providerRevision']);assertSyntheticScreen(body.context);if(body.clientId&&!/^demo-client-[a-z]+$/.test(body.clientId))throw Error('Real client is not authorized');result=await app.quote(principal,body);}
  else if(path==='execute'&&writing){keys(body,['quoteId','operationId','confirmed']);result=await app.execute(principal,body.quoteId,body.operationId,body.confirmed===true);}
  else if(/^planning\/[-a-zA-Z0-9]+$/.test(path)&&!writing)result=await app.planningStatus(principal,path.split('/')[1]);
  else if(/^operations\/[-a-zA-Z0-9]+$/.test(path)&&!writing)result=await app.operation(principal,path.split('/')[1]);
  else{const m=/^conversations\/([-a-zA-Z0-9]+)(?:\/(confirm-client|confirm-workouts))?$/.exec(path);if(!m)throw Error('Unsupported action');
   if(!writing&&!m[2])result=await app.view(principal,m[1]);
   else if(writing&&m[2]==='confirm-client'){keys(body,['revision','duplicateConfirmed']);result=await app.confirmClient(principal,m[1],body.revision,body.duplicateConfirmed===true);}
   else if(writing&&m[2]==='confirm-workouts'){keys(body,['revision','items','confirmWarnings']);if(!Array.isArray(body.items))throw Error('Invalid confirmation');result=await app.confirmWorkouts(principal,m[1],body.revision,body.items,body.confirmWarnings===true);}
   else throw Error('Unsupported action');
  }
  if(writing||initializing){await flush(true);flush=undefined;}respond(200,result);
 }catch(e){if(flush)try{await flush(true);}catch{/* Fenced lease/reservations remain; do not retry the provider or silently reset state. */}
  d.onRejected?.(e);
  // Do not print request bodies, bearer tokens, identities or provider errors to platform logs.
  console.error('CoachFlow AI beta request rejected',e instanceof Error?e.name:'Error');respond(400,{error:localUserError(e)});
 }
};}
export function productionBetaDependencies(env:Readonly<Record<string,string|undefined>>):BetaDependencies{
 if(env.VERCEL==='1'&&!executionReported){console.info('CoachFlow AI execution fingerprint',manualProposal().planHash);executionReported=true;}
 const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 // Created lazily: disabled deployments need no service-role key and do not query the database.
 const url=env.SUPABASE_URL??env.VITE_SUPABASE_URL,anonKey=env.SUPABASE_ANON_KEY??env.VITE_SUPABASE_ANON_KEY;
 const admin=()=>{if(!url||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('Beta database not configured');return createClient(url,env.SUPABASE_SERVICE_ROLE_KEY,options);};
 return{env,verify:async token=>{if(!url||!anonKey)return null;const {data,error}=await createClient(url,anonKey,options).auth.getUser(token);return error?null:data.user;},database:{
  read:async owner=>{const {data,error}=await admin().from('coachflow_ai_beta_state').select('trainer_id,revision,payload').eq('trainer_id',owner).maybeSingle();if(error)throw Error('Beta storage unavailable');return data as BetaRow|null;},
  acquire:async(owner,token)=>{const {data,error}=await admin().rpc('coachflow_ai_beta_acquire',{p_trainer_id:owner,p_token:token});if(error)throw Error('Beta storage locked or unavailable');return data as BetaRow;},
  commit:async(owner,token,revision,state,release)=>{const {data,error}=await admin().rpc('coachflow_ai_beta_checkpoint',{p_trainer_id:owner,p_token:token,p_revision:revision,p_payload:state,p_release:release});if(error||typeof data!=='number')throw Error('Durable beta checkpoint failed');return data;},
 }};
}
