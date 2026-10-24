import http from 'node:http';
import {spawn} from 'node:child_process';
const trainer='a3600000-0000-4000-8000-000000000007';
const user={id:trainer,email:'trial@coachflow.test',aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{first_name:'Тест',last_name:'Тренер'},created_at:new Date().toISOString()};
let state='free',notice=false,preferred='olive';
const profile={id:trainer,email:user.email,first_name:'Тест',last_name:'Тренер',full_name:'Тест Тренер',phone:'',city:'',bio:'',avatar_url:null};
const roster=()=>Array.from({length:5},(_,i)=>({id:`a3600000-0000-4000-8000-${String(1060+i).padStart(12,'0')}`,trainer_id:trainer,first_name:['Анна','Борис','Вера','Глеб','Дарья'][i],last_name:'Тест',created_at:new Date(2026,0,i+1).toISOString(),is_active:true,access_locked:state==='free'&&i>2,color_label:state==='trial'?'olive':null,notes:'',goal:state==='free'&&i>2?'':'Поддержание формы',weight:null}));
const entitlement=()=>({trainer_id:trainer,plan:state==='trial'?'pro':'free',source:state==='trial'?'trial':null,server_now:new Date().toISOString(),trial_started_at:new Date(Date.now()-12*86400000).toISOString(),trial_ends_at:new Date(Date.now()+(state==='trial'?2*86400000:-1000)).toISOString(),remaining_days:state==='trial'?2:0,preferred_accent_theme:preferred,effective_accent_theme:state==='trial'?preferred:'standard',free_access_fixed_at:state==='free'?new Date().toISOString():null});
const server=http.createServer(async(req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,DELETE,OPTIONS');res.setHeader('Content-Type','application/json');res.setHeader('Access-Control-Expose-Headers','Content-Range');res.setHeader('Content-Range','0-0/0');
 if(req.method==='OPTIONS'){res.end();return;}
 const url=new URL(req.url,'http://localhost');let body='';for await(const chunk of req)body+=chunk;
 const payload=body?JSON.parse(body):{};let result=[];
 if(url.pathname==='/test/state'){state=url.searchParams.get('plan')??'free';notice=false;result={state};}
 else if(url.pathname==='/test/stop'){res.end('{}');vite.kill();server.close();return;}
 else if(url.pathname==='/auth/v1/token'){const jwt=[{alg:'HS256',typ:'JWT'},{sub:trainer,exp:Math.floor(Date.now()/1000)+3600,aud:'authenticated',role:'authenticated'}].map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.')+'.local-test-only';result={access_token:jwt,refresh_token:'local-test-only',expires_in:3600,token_type:'bearer',user};}
 else if(url.pathname==='/auth/v1/user')result=user;
 else if(url.pathname.endsWith('/get_my_entitlement'))result=entitlement();
 else if(url.pathname.endsWith('/list_my_clients'))result=roster();
 else if(url.pathname.endsWith('/get_my_client'))result=roster().find(c=>c.id===payload.p_client_id&&!c.access_locked)??null;
 else if(url.pathname.endsWith('/set_my_accent_theme')){preferred=payload.p_theme;result=entitlement();}
 else if(url.pathname.endsWith('/claim_trial_notice')){result=notice?null:(state==='trial'?'three_days':'ended');notice=true;}
 else if(url.pathname.endsWith('/trainer_profiles'))result=req.headers.accept?.includes('object')?profile:[profile];
 else if(req.headers.accept?.includes('object'))result=null;
 res.end(JSON.stringify(result));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const mockUrl=`http://127.0.0.1:${server.address().port}`;
const vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5179','--strictPort'],{windowsHide:true,env:{...process.env,VITE_SUPABASE_URL:mockUrl,VITE_SUPABASE_ANON_KEY:'local-test-only',VITE_DATA_PROVIDER:'supabase'},stdio:['ignore','pipe','pipe']});
vite.stdout.pipe(process.stdout);vite.stderr.pipe(process.stderr);console.log('MOCK_API='+mockUrl);console.log('LOCAL_UI=http://127.0.0.1:5179/app');
vite.on('exit',()=>server.close());
