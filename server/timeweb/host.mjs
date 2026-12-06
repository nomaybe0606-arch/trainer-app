import {createServer} from 'node:http';

/** Host only; existing handler retains Auth, ownership, finance and durable operations. */
export function createCoachflowServer({env=process.env,handler,readiness}={}) {
 let load;
 const allowed=new Set([env.APP_PUBLIC_URL,env.AI_BETA_ALLOWED_ORIGIN].filter(Boolean).map(v=>new URL(v).origin));
 const ready=readiness??(async()=>{
  if(!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY)return false;
  const headers={apikey:env.SUPABASE_ANON_KEY,Authorization:'Bearer '+(env.SUPABASE_SERVICE_ROLE_KEY??env.SUPABASE_ANON_KEY)};
  // The official gateway denies the OpenAPI root by design. A zero-row catalog
  // query checks REST + DB readiness without loading any personal data.
  const results=await Promise.all(['/auth/v1/health','/rest/v1/exercise_library?select=id&limit=0'].map(path=>fetch(new URL(path,env.SUPABASE_URL),{headers,signal:AbortSignal.timeout(4000)})));
  return results.every(r=>r.ok);
 });
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store, no-transform');
  res.setHeader('X-Content-Type-Options','nosniff');
  const json=(status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(value));};
  try{
   const url=new URL(req.url??'/','http://internal');
   if(req.method==='GET'&&url.pathname==='/healthz')return json(200,{status:'ok'});
   if(req.method==='GET'&&url.pathname==='/readyz'){let ok=false;try{ok=await ready();}catch{/* No upstream details or credentials in public health. */}return json(ok?200:503,{status:ok?'ready':'unavailable'});}
   if(url.pathname!=='/api/coachflow-ai')return json(404,{error:'Not found'});
   if(req.headers.origin&&!allowed.has(req.headers.origin))return json(403,{error:'Origin not allowed'});
   if(!['GET','POST'].includes(req.method??'')){res.setHeader('Allow','GET, POST');return json(405,{error:'Method not allowed'});}
   // Never retry the handler on transport/provider failure. A disconnect does not replay a POST.
   const execute=handler??(await(load??=import('../../api/coachflow-ai.ts'))).default;
   await execute(req,res);
  }catch{
   console.error(JSON.stringify({event:'http_handler_failed',method:req.method,path:'/api/coachflow-ai'}));
   if(!res.headersSent)json(500,{error:'Сервис временно недоступен. Запрос не будет отправлен повторно автоматически.'});
   else res.end();
  }
 });
 server.requestTimeout=330000;server.headersTimeout=20000;server.keepAliveTimeout=5000;
 return server;
}
