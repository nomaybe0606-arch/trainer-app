import {requestProfile} from './requestContext.ts';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {LocalMvp} from '../mvp/service.ts';
import {MvpLunaRuntime,manualProposal,hash,LUNA_TEST_POLICY} from '../mvp/luna/runtime.ts';
import {localUserError,recoveredFailure} from '../mvp/errors.ts';
import {assertBetaOwner,betaEnabled,assertSyntheticScreen} from './access.ts';
import type {VerifiedBetaUser} from './access.ts';
import {BetaLunaStorage,initialBetaState} from './storage.ts';
import type {BetaState} from './storage.ts';
import {HostedDomain,initialDomainState} from './domain.ts';
import {administrativeCommand} from '../mvp/luna/command.ts';
import {privateProviderBoundary} from './privacy.ts';
import {streamResponse} from '../mvp/streamResponse.ts';
import {RelationalDatabase} from './relational.ts';
export interface BetaRow {trainer_id:string;revision:number;payload:BetaState|null;lease_until?:string|null}
export interface BetaDatabase {read(owner:string,projection?:'status'|'interactive'):Promise<BetaRow|null>;acquire(owner:string,token:string):Promise<BetaRow>;commit(owner:string,token:string,revision:number,state:BetaState,release:boolean):Promise<number>}
export interface BetaDependencies {env:Readonly<Record<string,string|undefined>>;verify(token:string):Promise<VerifiedBetaUser|null>;database:BetaDatabase;relational?:RelationalDatabase;domain?:(token:string,owner:string,state:import('./domain.ts').DomainState,flush:()=>Promise<void>)=>HostedDomain;fetch?:typeof fetch;onRejected?:(error:unknown)=>void;allowMockForTests?:boolean}
let executionReported=false;
/** Restore only a known unexecuted input in a single empty dialogue; never reconstruct pseudonyms. */
export function recoverableInput(state:BetaState,field:boolean){
 const cp=field?state.fieldApp:state.app;if(!cp||cp.chats.length!==1||cp.chats[0][1].messages.length||cp.operations.length||Object.keys(state.domain?.operations??{}).length)return undefined;
 const failed=cp.planning.filter(([,r])=>r.status==='failed').at(-1);if(!failed)return undefined;
 try{const saved=state.artifacts['requests/'+hash('planning-'+failed[0])+'/request.json'] as {request?:{messages?:Array<{role:string;content:string}>}}|undefined,body=JSON.parse(saved?.request?.messages?.find(m=>m.role==='user')?.content??'{}'),message=body.contextBlocks?.find((b:{kind:string})=>b.kind==='client')?.content?.message;
  if(typeof message==='string'&&message.trim()&&message.length<=10000&&!message.includes('CF_PRIVATE_'))return{message,planningId:failed[0]};
 }catch{/* Absent or malformed diagnostics are never repaired. */}return undefined;
}
function keys(v:object,allowed:string[]){if(!v||Array.isArray(v)||Object.keys(v).some(k=>!allowed.includes(k)))throw Error('Invalid operation fields');}
async function parse(req:IncomingMessage){let text='';for await(const part of req){text+=part.toString();if(Buffer.byteLength(text)>40000)throw Error('Request too large');}const b=JSON.parse(text||'{}');if(!b||typeof b!=='object'||Array.isArray(b))throw Error('Invalid body');return b;}
/** Same-origin authenticated server endpoint. Never accepts an owner/principal or provider URL from the browser. */
export function betaHandler(d:BetaDependencies){return async(req:IncomingMessage,res:ServerResponse)=>{
 let stream:ReturnType<typeof streamResponse>|undefined,route='unresolved',requestRefs:Record<string,string>={};
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');const respond=(status:number,value:unknown)=>{console.info('CoachFlow AI timing',JSON.stringify({path:route,...requestRefs,status,serverTotalMs:Math.round(performance.now()-started),timings}));if(stream){if(status===200)stream.finish(value);else stream.fail((value as {error?:string}).error??'Не удалось получить полный ответ. Проверяю сохранённое состояние.');return;}res.statusCode=status;res.end(JSON.stringify(value));};
 const started=performance.now(),timings:Record<string,{ms:number;count:number}>={};const metric=(stage:string,ms:number)=>{const v=timings[stage]??{ms:0,count:0};v.ms+=Math.round(ms*100)/100;v.count++;timings[stage]=v;};let mark=performance.now();
 let flush:((release?:boolean)=>Promise<void>)|undefined;
 try{
  if(!betaEnabled(d.env)){respond(200,{enabled:false});return;}
  const bearer=req.headers.authorization;if(!bearer?.startsWith('Bearer ')||bearer.length>12000){respond(401,{code:'AUTH_REQUIRED',error:'Войдите в CoachMate.'});return;}
  const verified=await d.verify(bearer.slice(7));
  if(!verified){respond(401,{code:'AUTH_REQUIRED',error:'Сессия истекла. Обновите вход.'});return;}
  metric('authorization',performance.now()-mark);mark=performance.now();
  let owner:string;try{owner=assertBetaOwner(verified,d.env).userId;}catch{respond(404,{enabled:false});return;}
  const origin=d.env.AI_BETA_ALLOWED_ORIGIN;if(!origin||req.headers.origin&&req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site'){respond(403,{error:'Доступ запрещён.'});return;}
  const url=new URL(req.url??'/',origin),path=url.searchParams.get('path')??'status';if(!/^[a-zA-Z0-9/-]{1,180}$/.test(path))throw Error('Invalid route');route=path;
  const writing=req.method==='POST';if(!writing&&req.method!=='GET')throw Error('Method not allowed');
  if(writing&&(req.headers.origin!==origin||!String(req.headers['content-type']).startsWith('application/json')))throw Error('Same-origin JSON required');
  if(writing&&d.relational&&req.headers['x-cf-ai-protocol']!=='2'){respond(400,{code:'AI_CLIENT_UPDATE_REQUIRED',error:'Обновите CoachMate перед отправкой сообщения помощнику. Новых действий и обращений к модели не было.'});return;}
  const body=writing?await parse(req):{};requestRefs=Object.fromEntries(['planningId','operationId','quoteId'].filter(k=>typeof body[k]==='string'&&/^[-a-zA-Z0-9]{10,100}$/.test(body[k])).map(k=>[k,body[k]]));
  const token=randomUUID();let row=d.relational?await d.relational.open(owner,token,path,body,String(req.headers['x-cf-conversation']??''),writing):writing?await d.database.acquire(owner,token):await d.database.read(owner,path==='status'?'status':'interactive'),initializing=false;
  metric('state_read_or_acquire',performance.now()-mark);mark=performance.now();
  const field=d.env.AI_BETA_DOMAIN_ENABLED==='true';
  if(!writing&&path==='bootstrap'&&(!row?.payload||field&&!row.payload.fieldApp)){row=await d.database.acquire(owner,token);initializing=true;}
  if(!writing&&path==='bootstrap'&&row?.payload){const cp=field?row.payload.fieldApp:row.payload.app;if(cp?.chats.length===1&&!cp.chats[0][1].messages.length&&cp.planning.some(([,p])=>p.status==='failed')&&!Object.keys(row.payload.artifacts).length)row=await d.database.read(owner);}
  if(row&&row.trainer_id!==owner)throw Error('Stored owner mismatch');
  const state=row?.payload??initialBetaState();if(state.version!==1||state.featureDisabled!==undefined&&typeof state.featureDisabled!=='boolean')throw Error('Unsupported state');let revision=row?.revision??0;
  if(state.featureDisabled===true){if((writing||initializing)&&!d.relational)await d.database.commit(owner,token,revision,state,true);respond(200,{enabled:false});return;}
  if(d.relational&&writing&&(['submit','execute'].includes(path)||path.includes('/confirm-'))){const replay=d.relational.replay();if(replay&&(replay.kind!=='confirmation'||path==='submit')){respond(replay.kind==='operation-failure'?400:200,replay);return;}}
  const statusMatch=/^(planning|operations)\/([-a-zA-Z0-9]+)$/.exec(path);
  if(!writing&&statusMatch&&d.relational){respond(200,await d.relational.status(path));return;}
  if(!writing&&statusMatch){
   const checkpoint=field?state.fieldApp:state.app,rows=statusMatch[1]==='planning'?checkpoint?.planning:checkpoint?.operations,record=rows?.find(([id])=>id===statusMatch[2])?.[1];
   const leased=!!row?.lease_until&&Date.parse(row.lease_until)>Date.now();
   if(!record){respond(200,leased?{status:'pending',phase:'Проверяю состояние запроса'}:{status:'not_received',error:'Сервер не принял запрос: изменений и обращений к модели не было.'});return;}
   if(record.owner!==(field?owner:'demo-trainer'))throw Error('Stored operation owner mismatch');
   const interrupted=record.status==='pending'&&!leased;
   const failure=(interrupted||record.status==='failed')?recoveredFailure(statusMatch[1] as 'planning'|'operations',interrupted?'Запрос прерван на сервере.':record.error,'progress'in record?record.progress??[]:[],state.budget.entries.some(e=>e.status!=='completed')||statusMatch[1]==='operations'&&Object.entries(state.domain?.operations??{}).some(([id,r])=>id.includes(statusMatch[2])&&['pending','uncertain'].includes(r.status)),state.budget.entries.reduce((n,e)=>n+e.reservedMicros,0)+LUNA_TEST_POLICY.requestReserveRub*1e6<=state.budget.ceilingMicros&&state.budget.entries.filter(e=>!e.id.endsWith(':overage')).length<LUNA_TEST_POLICY.maxRequests):undefined;
   respond(200,{...failure,status:interrupted?'failed':record.status,error:interrupted?'Запрос был прерван на сервере. Ниже указаны подтверждённые действия; остальные действия не подтверждены. Автоматического повтора не было.':record.error,
    ...('quote'in record?{quote:record.quote}:{}),...('result'in record?{result:record.result}:{}),...('phase'in record?{phase:record.phase}:{}),...('progress'in record?{progress:record.progress}:{})});return;
  }

  let app:LocalMvp|null=null;
  flush=async(release=false)=>{if(!writing&&!initializing)throw Error('Read-only request');const checkpointStarted=performance.now();if(app){state.wallet=app.wallet.exportState();if(field)state.fieldApp=await app.checkpoint();else state.app=await app.checkpoint();}metric('checkpoint_build',performance.now()-checkpointStarted);const t=performance.now();revision=await d.database.commit(owner,token,revision,state,release);metric('durable_checkpoint',performance.now()-t);};
  if(writing&&path==='performance'){keys(body,['operationId','totalMs','quoteMs','executeMs','renderMs','refreshMs','firstVisibleTokenMs']);const op=state.fieldApp?.operations.find(([id])=>id===body.operationId)?.[1];if(!op||op.owner!==owner||op.status!=='completed')throw Error('Unknown completed operation');for(const k of ['totalMs','quoteMs','executeMs','renderMs','refreshMs','firstVisibleTokenMs'])if(!((k==='refreshMs'||k==='firstVisibleTokenMs')&&(body[k]===null||k==='firstVisibleTokenMs'&&body[k]===undefined))&&(typeof body[k]!=='number'||!Number.isFinite(body[k])||body[k]<0||body[k]>86400000))throw Error('Invalid duration');state.artifacts['performance/client-'+body.operationId+'.json']??={source:'browser-reported-not-server-trusted',at:new Date().toISOString(),...body};await d.database.commit(owner,token,revision,state,true);respond(200,{received:true});return;}
  if(field&&!d.domain)throw Error('Domain transport unavailable');
  if(field&&!state.domain)state.domain=initialDomainState();
  const domain=field&&!(path==='status'&&!writing)?d.domain!(bearer.slice(7),owner,state.domain!,()=>flush!()):undefined;
  if(domain){domain.metric=metric;domain.deferCompleted=true;if(d.relational){domain.reuseRequestReads=true;domain.expectedDraftLinks=state.fieldApp?.store.workouts.map(w=>({draftId:w.draftId,workoutId:w.snapshot.id,revision:w.snapshot.edit_revision}));domain.lockEntities=keys=>d.relational!.locks(keys);}}
  if(domain){
   const priorQuote=state.fieldApp?.quotes.find(([id])=>id===body.quoteId)?.[1],zone=body.context?.timezone??priorQuote?.intent.context?.timezone??d.env.AI_BETA_TIME_ZONE??'Europe/Moscow';if(typeof zone!=='string'||zone.length>100)throw Error('Invalid timezone');
   const pending=state.fieldApp?.chats.find(([id])=>id===body.conversationId)?.[1]?.pendingMessage,message=['quote','submit'].includes(path)?[pending,body.message].filter(Boolean).join('\n'):priorQuote?.sourceMessage??priorQuote?.intent.message;
   domain.includeHistory=['quote','submit'].includes(path)?requestProfile(message??'')==='analysis'||!!body.context?.workoutId:path==='execute'?priorQuote?.plan.kind==='training'||!!priorQuote?.plan.steps?.some(s=>['generate_training','revise_training','client_history'].includes(s.tool))||!!priorQuote?.intent.context?.workoutId:!(typeof message==='string'&&administrativeCommand(message));
   if(d.relational&&path.endsWith('/confirm-workouts')){domain.includeHistory=false;domain.skipCatalog=true;domain.includeTemplates=false;domain.workoutIds=[...new Set([...(state.fieldApp?.store.workouts.map(w=>w.snapshot.id)??[]),...(body.items??[]).flatMap((i:{draftId:string})=>state.domain?.reviews?.[i.draftId]?.scheduledWorkoutId?[state.domain.reviews[i.draftId].scheduledWorkoutId!]:[])])];}
   if(!writing){domain.includeHistory=false;domain.historyClientIds=[];}
   domain.includeTemplates=writing&&/шаблон|template/iu.test(message??'');
   if(['quote','submit'].includes(path)&&(body.context?.clientId||body.clientId))domain.historyClientIds=[body.context?.clientId??body.clientId];
   if(path==='execute'&&priorQuote){const ids=[...priorQuote.plan.targets.map(t=>t.clientId),...(priorQuote.plan.steps??[]).map(s=>s.args.clientId).filter((id):id is string=>typeof id==='string'&&!id.startsWith('$'))];if(!priorQuote.intent.context?.workoutId)domain.historyClientIds=[...new Set(ids)];}
   domain.localDay=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  }
  const principal=field?{trainerId:owner,subject:'authenticated-coachflow-beta'}:{trainerId:'demo-trainer',subject:'authenticated-isolated-synthetic-beta'};
  const storage=d.relational?d.relational.storage(state,()=>flush!()):new BetaLunaStorage(state,()=>flush!(),{deferNonCritical:true});
  // Two independent paid gates: owner approval in durable state + server flags/current plan.
  const paid=d.env.AI_BETA_PAID_ENABLED==='true'&&(!field||d.env.AI_BETA_EXTERNAL_DATA_APPROVED==='true');
  const luna=new MvpLunaRuntime({...d.env,LOCAL_AI_ENABLE_PAID:paid?'true':'false',LOCAL_AI_APPROVED_PLAN_SHA256:paid?d.env.AI_BETA_APPROVED_PLAN_SHA256:undefined,LOCAL_AI_APPROVED_EXECUTION_SHA256:d.env.AI_BETA_EXECUTION_PLAN_SHA256},{storage,fetch:d.fetch,operationId:d.relational?.operation,prepare:domain?request=>privateProviderBoundary(request,domain.clients.flatMap(c=>[c.first_name,c.last_name,c.phone??'',c.email??''])):undefined});
  if(path==='status'&&!writing){respond(200,{enabled:true,syntheticOnly:!field,paidEnabled:(await luna.status()).ready,storageRequired:true,planHash:manualProposal().planHash});return;}
  const checkpoint=field?state.fieldApp:state.app??undefined,sharedWallet=state.wallet??checkpoint?.wallet??state.app?.wallet;
  app=await LocalMvp.create({luna,domain,checkpoint:checkpoint&&sharedWallet?{...checkpoint,wallet:sharedWallet}:checkpoint,testTopUp:0,recoverInterrupted:writing});
  metric('hydrate_and_domain_context',performance.now()-mark);mark=performance.now();
  if(!checkpoint&&sharedWallet)app.wallet.importState(sharedWallet);
  if(!d.allowMockForTests)await app.useProvider(principal,'luna');
  let result:unknown;
  if(path==='bootstrap'&&!writing){const b=await app.bootstrap(principal,field),preferred=String(req.headers['x-cf-conversation']??''),selected=b.conversations.find(c=>c.id===preferred)??b.conversations[0];result={...b,...(d.relational?{conversations:d.relational.headers,storageMode:'relational'}:{}),initialView:selected?await app.view(principal,selected.id):undefined,csrf:'bearer-auth',beta:true,recoveredInput:recoverableInput(state,field)};}
  else if(path==='conversations'&&writing){keys(body,[]);result=await app.createChat(principal);}
  else if(path==='provider'&&writing){if(!d.allowMockForTests)throw Error('Unsupported action');keys(body,['provider']);if(!['mock','luna'].includes(body.provider))throw Error('Unknown provider');result={...await app.selectProvider(principal,body.provider),csrf:'bearer-auth',beta:true};}
  else if(path==='quote'&&writing){keys(body,['conversationId','expectedRevision','message','clientId','date','context','planningId','providerRevision']);if(!field){assertSyntheticScreen(body.context);if(body.clientId&&!/^demo-client-[a-z]+$/.test(body.clientId))throw Error('Real client is not authorized');}if(req.headers.accept==='text/event-stream')stream=streamResponse(res);result=await app.quote(principal,body,stream);}
  else if(path==='submit'&&writing&&d.relational){keys(body,['operationId','conversationId','expectedRevision','message','clientId','date','context','providerRevision']);
   d.relational.rememberView(await app.view(principal,body.conversationId));if(req.headers.accept==='text/event-stream')stream=streamResponse(res);
   const {operationId,...intent}=body,q=await app.quote(principal,{...intent,planningId:operationId},stream);
   if(q.confirmationRequired)result={kind:'confirmation',operationId,quote:q};else result=await app.execute(principal,q.id,operationId,false);
  }
  else if(path==='execute'&&writing){keys(body,['quoteId','operationId','confirmed']);result=await app.execute(principal,body.quoteId,body.operationId,body.confirmed===true);}
  else if(/^planning\/[-a-zA-Z0-9]+$/.test(path)&&!writing)result=await app.planningStatus(principal,path.split('/')[1]);
  else if(/^operations\/[-a-zA-Z0-9]+$/.test(path)&&!writing)result=await app.operation(principal,path.split('/')[1]);
  else{const m=/^conversations\/([-a-zA-Z0-9]+)(?:\/(confirm-client|confirm-workouts))?$/.exec(path);if(!m)throw Error('Unsupported action');
   if(!writing&&!m[2])result=await app.view(principal,m[1]);
   else if(writing&&m[2]==='confirm-client'){keys(body,['revision','duplicateConfirmed']);result=await app.confirmClient(principal,m[1],body.revision,body.duplicateConfirmed===true);}
   else if(writing&&m[2]==='confirm-workouts'){keys(body,['revision','items','confirmWarnings']);if(!Array.isArray(body.items))throw Error('Invalid confirmation');result=await app.confirmWorkouts(principal,m[1],body.revision,body.items,body.confirmWarnings===true);}
   else throw Error('Unsupported action');
  }
  metric('handle',performance.now()-mark);if(writing||initializing){state.artifacts['performance/server-'+token+'.json']={at:new Date().toISOString(),path,planningId:body.planningId??null,quoteId:body.quoteId??null,operationId:body.operationId??null,preCommitMs:performance.now()-started,finalCheckpointNotIncluded:true,timings:structuredClone(timings)};if(d.relational){result=d.relational.finishResult(result);const compact=result as any;if(domain&&compact.kind==='operation-result'){const ids=new Set([...(compact.drafts??[]).map((v:any)=>v.clientId),...(compact.messages??[]).flatMap((m:any)=>[m.clientCreatedId,...(m.results??[]).map((r:any)=>r.clientId)])]);compact.clientLabels=Object.fromEntries(domain.clients.filter(c=>ids.has(c.id)).map(c=>[c.id,[c.first_name,c.last_name].filter(Boolean).join(' ')]));}}await flush(true);flush=undefined;if(d.relational)console.info('CoachFlow AI relational I/O',JSON.stringify({operationId:d.relational.operation,...d.relational.metrics}));}respond(200,result);
 }catch(e){if(flush)try{await flush(true);}catch{/* Fenced lease/reservations remain; do not retry the provider or silently reset state. */}
  d.onRejected?.(e);
  // Do not print request bodies, bearer tokens, identities or provider errors to platform logs.
  console.error('CoachFlow AI beta request rejected',e instanceof Error?e.name:'Error');const authUnavailable=e instanceof Error&&e.message==='Сервис авторизации временно недоступен.';respond(authUnavailable?503:400,{error:authUnavailable?e.message:localUserError(e)});
 }
};}
export function productionBetaDependencies(env:Readonly<Record<string,string|undefined>>):BetaDependencies{
 if(env.VERCEL==='1'&&!executionReported){console.info('CoachFlow AI execution fingerprint',manualProposal().planHash);executionReported=true;}
 const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 // Created lazily: disabled deployments need no service-role key and do not query the database.
 const url=env.SUPABASE_URL??env.VITE_SUPABASE_URL,anonKey=env.SUPABASE_ANON_KEY??env.VITE_SUPABASE_ANON_KEY;
 const admin=()=>{if(!url||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('Beta database not configured');return createClient(url,env.SUPABASE_SERVICE_ROLE_KEY,options);};
 const relational=env.AI_STORAGE_MODE==='relational'?new RelationalDatabase(admin()):undefined;
 return{env,relational,domain:(token,owner,state,flush)=>{if(!url||!anonKey)throw Error('Database not configured');return new HostedDomain(createClient(url,anonKey,{...options,global:{headers:{Authorization:'Bearer '+token}}}),owner,state,flush);},verify:async token=>{if(!url||!anonKey)return null;const {data,error}=await createClient(url,anonKey,options).auth.getUser(token);if(error&&(error.status===0||(error.status??0)>=500||error.name==='AuthRetryableFetchError'))throw Error('Сервис авторизации временно недоступен.');return error?null:data.user;},database:relational??{
  read:async(owner,projection)=>{const columns=projection?'trainer_id,revision,lease_until,stateVersion:payload->version,featureDisabled:payload->featureDisabled,authorization:payload->authorization,budget:payload->budget'+(projection==='interactive'?',app:payload->app,fieldApp:payload->fieldApp,wallet:payload->wallet,domain:payload->domain':''):'trainer_id,revision,payload,lease_until';const {data,error}=await admin().from('coachflow_ai_beta_state').select(columns).eq('trainer_id',owner).maybeSingle();if(error)throw Error('Beta storage unavailable');if(!data||!projection)return data as BetaRow|null;const r=data as any;return{trainer_id:r.trainer_id,revision:r.revision,lease_until:r.lease_until,payload:r.stateVersion==null?null:{version:r.stateVersion,featureDisabled:r.featureDisabled??undefined,authorization:r.authorization,budget:r.budget,app:r.app??null,fieldApp:r.fieldApp??undefined,wallet:r.wallet??undefined,domain:r.domain??undefined,artifacts:{},receipts:[]}};},
  acquire:async(owner,token)=>{const {data,error}=await admin().rpc('coachflow_ai_beta_acquire',{p_trainer_id:owner,p_token:token});if(error)throw Error('Beta storage locked or unavailable');return data as BetaRow;},
  commit:async(owner,token,revision,state,release)=>{const {data,error}=await admin().rpc('coachflow_ai_beta_checkpoint',{p_trainer_id:owner,p_token:token,p_revision:revision,p_payload:state,p_release:release});if(error||typeof data!=='number')throw Error('Durable beta checkpoint failed');return data;},
 }};
}
