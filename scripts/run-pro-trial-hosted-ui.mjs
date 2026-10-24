import http from 'node:http';import {createServer as createViteServer} from 'vite';import {randomBytes} from 'node:crypto';
import {TARGET,BASE,identityGate,apiKeys,createFixture,signin,request,must,sql,quote,assertOwn,save} from './pro-trial-hosted-tools.mjs';
identityGate();const keys=apiKeys(),tag='ui'+randomBytes(5).toString('hex'),user=await createFixture(keys,tag,'ui'),session=await signin(keys,user),events=[];
const token=session.access_token,clients=[];
for(let i=0;i<5;i++)clients.push(must(await request(keys,'/rest/v1/clients?select=id',{token,method:'POST',headers:{Prefer:'return=representation'},body:{trainer_id:user.id,first_name:['Анна','Борис','Вера','Глеб','Дарья'][i],last_name:'Тест',goal:'Сохранённая цель',color_label:'olive'}}),'UI fixture client')[0]);
must(await request(keys,'/rest/v1/rpc/set_my_accent_theme',{token,method:'POST',body:{p_theme:'olive'}}),'UI theme');
const wid=must(await request(keys,'/rest/v1/rpc/save_workout_plan_atomic',{token,method:'POST',body:{p_workout_id:null,p_template_id:null,p_client_id:clients[3].id,p_name:'Проверка черновика',p_scheduled_date:new Date().toISOString().slice(0,10),p_scheduled_time:'12:00:00',p_entries:[{exercise_id:'22222222-2222-2222-2222-222222222201',sets:2,reps:10,rest_seconds:30}],p_expected_updated_at:null}}),'UI workout');
const state=mode=>{
 assertOwn(user,tag);
 const delta={three:'3 days',one:'1 day',ended:'-1 second',window:'-4 hours'}[mode];
 if(mode==='pro')sql(`UPDATE public.trainer_entitlements SET pro_source='manual',pro_valid_from=clock_timestamp() WHERE trainer_id=${quote(user.id)}::uuid`);
 else if(delta){sql(`UPDATE public.trainer_entitlements SET pro_source=NULL,pro_valid_from=NULL,pro_valid_until=NULL,trial_started_at=clock_timestamp()-interval '15 days',trial_ends_at=clock_timestamp()+interval '${delta}' WHERE trainer_id=${quote(user.id)}::uuid`);
  if(mode==='ended'||mode==='window')sql(`UPDATE public.workout_start_receipts r SET started_at=e.trial_ends_at-interval '1 hour',trial_ends_at=e.trial_ends_at,completion_deadline=e.trial_ends_at+interval '3 hours' FROM public.trainer_entitlements e WHERE r.trainer_id=e.trainer_id AND e.trainer_id=${quote(user.id)}::uuid`);
 }else throw new Error('Unknown UI state');
};state('three');
let vite;
const proxy=http.createServer(async(req,res)=>{
 try{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname.startsWith('/test/')){
  if(req.headers.origin){res.writeHead(403);res.end();return;}
  if(u.pathname==='/test/state'){state(u.searchParams.get('mode'));res.end(JSON.stringify({mode:u.searchParams.get('mode')}));return;}
  if(u.pathname==='/test/status'){res.end(JSON.stringify({target:TARGET,user_id:user.id,workout_id:wid,client_id:clients[3].id,events}));return;}
  if(u.pathname==='/test/stop'){save('ui-fixture-events.json',{target:TARGET,tag,user_id:user.id,events,finished_at:new Date().toISOString()});assertOwn(user,tag);must(await request(keys,'/auth/v1/admin/users/'+user.id,{admin:true,method:'DELETE'}),'Clean UI fixture');res.end('{}');await vite.close();proxy.close();return;}
  res.writeHead(404);res.end();return;
 }
 res.setHeader('Access-Control-Allow-Origin','http://127.0.0.1:5179');res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS');res.setHeader('Access-Control-Expose-Headers','Content-Range');
 if(req.method==='OPTIONS'){res.end();return;}
 if(req.headers.apikey!==keys.anon||u.pathname.startsWith('/auth/v1/admin')){res.writeHead(403);res.end('{}');return;}
 let body='';for await(const chunk of req)body+=chunk;
 const headers={};for(const k of ['authorization','apikey','content-type','accept','prefer','range','x-client-info','x-supabase-api-version'])if(req.headers[k])headers[k]=req.headers[k];
 const r=await fetch(new URL(req.url,BASE),{method:req.method,redirect:'error',headers,body:['GET','HEAD'].includes(req.method)?undefined:body,signal:AbortSignal.timeout(25000)});const data=await r.text();
 if(u.pathname.endsWith('/claim_trial_notice')){let stage=null;try{stage=JSON.parse(data);}catch{};events.push({type:'notice_claim',stage,status:r.status,time:new Date().toISOString()});}
 if(req.method!=='GET'&&u.pathname.includes('/workout'))events.push({type:'workout_mutation',path:u.pathname,status:r.status,time:new Date().toISOString()});
 for(const k of ['content-type','content-range'])if(r.headers.get(k))res.setHeader(k,r.headers.get(k));res.writeHead(r.status);res.end(data);
 }catch(e){res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({message:e.message}));}
});
await new Promise(r=>proxy.listen(0,'127.0.0.1',r));const proxyUrl=`http://127.0.0.1:${proxy.address().port}`;
process.env.VITE_SUPABASE_URL=proxyUrl;process.env.VITE_SUPABASE_ANON_KEY=keys.anon;process.env.VITE_DATA_PROVIDER='supabase';
vite=await createViteServer({configFile:'vite.config.ts',server:{host:'127.0.0.1',port:5179,strictPort:true},plugins:[{name:'owned-trial-ui-bootstrap',configureServer(server){server.middlewares.use(async(req,res,next)=>{if(req.url!=='/__trial_test/bootstrap')return next();try{const s=await signin(keys,user);s.expires_at=Math.floor(Date.now()/1000)+s.expires_in;res.setHeader('Content-Type','text/html');res.setHeader('Cache-Control','no-store');res.end(`<html><body>Открываем тестовый CoachFlow<script>sessionStorage.setItem('coachflowAuthStorageMode','session');localStorage.setItem('coachflowRememberTrainerSession','false');sessionStorage.setItem('coachflowAuthSession',${JSON.stringify(JSON.stringify(s))});location.replace('/app');</script></body></html>`);}catch{res.writeHead(500);res.end('Test sign-in failed');}});}}]});
await vite.listen();console.log('TEST_UI=http://127.0.0.1:5179/__trial_test/bootstrap');console.log('CONTROL='+proxyUrl);console.log('All frontend requests proxy only to '+TARGET+'; fixture credentials remain in process memory.');
