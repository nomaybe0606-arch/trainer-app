import {readSse} from '../../experiments/coachflow-ai/src/timeweb/stream.ts';
import {finishProtectedResponse} from './updateSafety.ts';
export interface AiSession {access_token:string;expires_at?:number;user:{id:string}}
export interface AiAuth {getSession():Promise<{data:{session:AiSession|null};error?:unknown}>;refreshSession():Promise<{data:{session:AiSession|null};error?:unknown}>}
export class AiRequestError extends Error {
 readonly kind:'auth'|'access'|'network'|'server'|'validation';readonly status?:number;
 constructor(kind:AiRequestError['kind'],message:string,status?:number){super(message);this.kind=kind;this.status=status;this.name='AiRequestError';}
}
async function bounded<T>(promise:Promise<T>){let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([promise,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new AiRequestError('network','Сервис авторизации временно не отвечает. Сообщение сохранено.')),20000);})]);}finally{clearTimeout(timer);}}
/** Shares the app's Auth client. Only an explicit pre-execution AUTH_REQUIRED can be retried. */
export function createAiTransport(auth:AiAuth,trainerId:string,fetcher:typeof fetch=fetch){
 let refresh:Promise<AiSession>|undefined;
 const owned=(s:AiSession|null)=>{if(!s||s.user.id!==trainerId||!s.access_token)throw new AiRequestError('auth','Войдите в CoachMode повторно.');return s;};
 const renew=()=>{if(!refresh)refresh=bounded(auth.refreshSession()).then(r=>{if(r.error){const e=r.error as {name?:string;status?:number};if(e.name==='AuthRetryableFetchError'||e.status===0||(e.status??0)>=500)throw new AiRequestError('network','Сервис авторизации временно недоступен. Сообщение сохранено.');throw new AiRequestError('auth','Не удалось обновить сессию. Войдите в CoachMode повторно.');}return owned(r.data.session);}).catch(e=>{if(e instanceof AiRequestError)throw e;throw new AiRequestError('network','Сервис авторизации временно недоступен. Сообщение сохранено.');}).finally(()=>{refresh=undefined;});return refresh;};
 return async(path:string,body?:unknown,options?:AiStreamOptions)=>{
  let current;try{current=await bounded(auth.getSession());}catch(e){if(e instanceof AiRequestError)throw e;throw new AiRequestError('network','Не удалось проверить сессию. Проверьте соединение.');}if(current.error){const e=current.error as {name?:string;status?:number};if(e.name==='AuthSessionMissingError'||e.status===400||e.status===401)throw new AiRequestError('auth','Войдите в CoachMode повторно.');throw new AiRequestError('network','Не удалось проверить сессию. Проверьте соединение.');}let session=owned(current.data.session);
  if(session.expires_at!==undefined&&session.expires_at<=Date.now()/1000+(body===undefined?30:360))session=await renew();
  for(let attempt=0;attempt<2;attempt++){
   let r:Response;try{r=await fetcher('/api/coachflow-ai?path='+encodeURIComponent(path),{method:body===undefined?'GET':'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(body===undefined?20000:270000),headers:{Authorization:'Bearer '+session.access_token,'X-CF-AI-Protocol':'2',...(body===undefined?{}:{'Content-Type':'application/json'}),...(options?.onPreview&&['quote','submit'].includes(path)?{Accept:'text/event-stream'}:{}),...(options?.conversationId&&path==='bootstrap'?{'X-CF-Conversation':options.conversationId}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});}catch{throw new AiRequestError('network','Соединение прервано. Проверяю результат без повторного обращения к модели.');}
   let result:any;try{result=await readAiResponse(r,options);}catch(e){if(e instanceof AiRequestError)throw e;throw new AiRequestError('server','Сервер временно не отвечает. Проверяю состояние запроса.',r.status);}
   if(r.status===401&&result.code==='AUTH_REQUIRED'&&attempt===0){const newer=owned((await bounded(auth.getSession())).data.session);session=newer.access_token!==session.access_token?newer:await renew();continue;}
   if(r.status===401)throw new AiRequestError('auth','Войдите в CoachMode повторно.',401);
   if(result.enabled===false||r.status===403||r.status===404)throw new AiRequestError('access',result.error??'AI-помощник сейчас недоступен для этого аккаунта.',r.status);
   if(!r.ok)throw new AiRequestError(r.status===400?'validation':'server',typeof result.error==='string'?result.error:'Не удалось выполнить запрос. Проверяю сохранённое состояние.',r.status);
   return result;
  }
  throw new AiRequestError('auth','Войдите в CoachMode повторно.');
 };
}
export function aiErrorMessage(error:unknown){return error instanceof Error?error.message:'Не удалось получить ответ. Проверьте соединение.';}
export interface AiStreamOptions {onPreview?:(text:string)=>void;conversationId?:string}
/** A missing final event is a disconnected subscription, never permission to replay the POST. */
export async function readAiResponse(response:Response,options?:AiStreamOptions):Promise<any>{
 if(!response.headers.get('content-type')?.includes('text/event-stream'))return response.json();
 if(!response.ok||!response.body)throw new AiRequestError('server','Не удалось получить ответ сервера.',response.status);
 let result:unknown,completed=false,error:string|undefined,previous='';
 try{await readSse(response.body,data=>{const event=JSON.parse(data);if(completed||error)throw Error('Event after completion');
  if(event.type==='delta'||event.type==='preview'){if(typeof event.text!=='string')throw Error('Invalid text fragment');const next=event.type==='delta'?previous+event.text:event.text;if(next.length>12000||!next.startsWith(previous))throw Error('Invalid text fragment');previous=next;options?.onPreview?.(previous);}
  else if(event.type==='result'){completed=true;result=event.value;}
  else if(event.type==='error')error=typeof event.message==='string'?event.message:'Ответ не прошёл проверку.';
  else if(!['start','heartbeat'].includes(event.type))throw Error('Unknown stream event');
 });}catch{throw new AiRequestError('network','Соединение прервано. Восстанавливаю результат без повторного обращения к модели.');}finally{finishProtectedResponse(response);}
 if(error)throw new AiRequestError('validation',error,response.status);
 if(!completed)throw new AiRequestError('network','Соединение прервано. Восстанавливаю результат без повторного обращения к модели.');
 return result;
}
