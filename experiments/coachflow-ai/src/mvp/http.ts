import {localUserError} from './errors.ts';
import {streamResponse} from './streamResponse.ts';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {LocalBearerAuthenticator} from '../server/service.ts';
import {AccessDenied} from '../server/ports.ts';
import type {LocalMvp,Intent} from './service.ts';
async function body(req:IncomingMessage){let data='';for await(const part of req){data+=part.toString();if(Buffer.byteLength(data)>40000)throw Error('Сообщение слишком большое.');}return JSON.parse(data||'{}');}
const equal=(a:string,b:string)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
/** Only installed by the dedicated loopback dev command. No CORS, real accounts or externally supplied principal. */
export function localMvpMiddleware(app:LocalMvp){
 const token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex'),auth=new LocalBearerAuthenticator(token),cookie='cf_ai_local_'+randomBytes(4).toString('hex');
 return async(req:IncomingMessage,res:ServerResponse,next:()=>void)=>{
  const path=(req.url??'').split('?')[0];if(!path.startsWith('/api/local-ai/')){next();return;}
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  let stream:ReturnType<typeof streamResponse>|undefined;try{
   const host=req.headers.host??'';if(!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host))throw new AccessDenied();
   if(req.headers.origin&&req.headers.origin!==`http://${host}`)throw new AccessDenied();
   if(req.headers['sec-fetch-site']==='cross-site')throw new AccessDenied();
   const cookies=String(req.headers.cookie??'').split(';').map(s=>s.trim()),supplied=cookies.find(s=>s.startsWith(cookie+'='))?.slice(cookie.length+1)??'';
   if(path==='/api/local-ai/bootstrap'&&req.method==='GET'&&!supplied)res.setHeader('Set-Cookie',`${cookie}=${token}; HttpOnly; SameSite=Strict; Path=/api/local-ai`);
   else if(!equal(supplied,token))throw new AccessDenied();
   if(req.method!=='GET'&&(!req.headers.origin||!equal(String(req.headers['x-cf-csrf']??''),csrf)))throw new AccessDenied();
   const p=await auth.authenticate('Bearer '+token);let result:unknown;
   if(path==='/api/local-ai/bootstrap'&&req.method==='GET')result={...await app.bootstrap(p),csrf};
   else if(path==='/api/local-ai/provider'&&req.method==='POST'){const b=await body(req);if(Object.keys(b).join(',')!=='provider'||!['mock','luna'].includes(b.provider))throw new AccessDenied();result={...await app.selectProvider(p,b.provider),csrf};}
   else if(/^\/api\/local-ai\/planning\/[-a-zA-Z0-9]+$/.test(path)&&req.method==='GET')result=await app.planningStatus(p,path.split('/').at(-1)!);
   else if(path==='/api/local-ai/conversations'&&req.method==='POST'){const b=await body(req);if(Object.keys(b).length)throw Error('Empty body required');result=await app.createChat(p);}
   else if(path==='/api/local-ai/quote'&&req.method==='POST'){const input=await body(req) as Intent;if(req.headers.accept==='text/event-stream')stream=streamResponse(res);result=await app.quote(p,input,stream);}
   else if(path==='/api/local-ai/execute'&&req.method==='POST'){const b=await body(req);if(Object.keys(b).sort().join(',')!=='confirmed,operationId,quoteId')throw Error('Invalid operation fields');result=await app.execute(p,b.quoteId,b.operationId,b.confirmed===true);}
   else if(/^\/api\/local-ai\/operations\/[-a-zA-Z0-9]+$/.test(path)&&req.method==='GET')result=await app.operation(p,path.split('/').at(-1)!);
   else{const m=/^\/api\/local-ai\/conversations\/([-a-zA-Z0-9]+)(?:\/(confirm-client|confirm-workout|confirm-workouts))?$/.exec(path);
    if(!m){res.statusCode=404;res.end(JSON.stringify({error:'Не найдено.'}));return;}
    if(req.method==='GET'&&!m[2])result=await app.view(p,m[1]);
    else if(req.method==='POST'&&m[2]){const b=await body(req);if(m[2]==='confirm-client'){if(Object.keys(b).some(k=>!['revision','duplicateConfirmed'].includes(k)))throw Error('Invalid confirmation');result=await app.confirmClient(p,m[1],b.revision,b.duplicateConfirmed===true);}
     else if(m[2]==='confirm-workouts'){if(Object.keys(b).some(k=>!['revision','items','confirmWarnings'].includes(k))||!Array.isArray(b.items))throw Error('Invalid confirmation');result=await app.confirmWorkouts(p,m[1],b.revision,b.items,b.confirmWarnings===true);}
     else{if(Object.keys(b).sort().join(',')!=='draftId,draftRevision,revision')throw Error('Invalid confirmation');result=await app.confirmWorkout(p,m[1],b.revision,b.draftId,b.draftRevision);}}
    else throw Error('Метод недоступен.');
   }
   if(stream)stream.finish(result);else res.end(JSON.stringify(result));
  }catch(e){const error=e instanceof AccessDenied?'Доступ запрещён.':localUserError(e);if(stream)stream.fail(error);else{res.statusCode=e instanceof AccessDenied?403:400;res.end(JSON.stringify({error}));}}
 };
}
