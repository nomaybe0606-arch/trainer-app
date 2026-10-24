import {readFileSync,writeFileSync} from 'node:fs';
const dir='output/release-operations-20261020/private/vercel';
const auth=JSON.parse(readFileSync(dir+'/auth.json','utf8')),config=JSON.parse(readFileSync(dir+'/config.json','utf8'));
async function get(path,query={}){const u=new URL(path,'https://api.vercel.com');if(config.currentTeam)u.searchParams.set('teamId',config.currentTeam);for(const[k,v]of Object.entries(query))u.searchParams.set(k,v);const r=await fetch(u,{headers:{Authorization:'Bearer '+auth.token},redirect:'error'});const b=await r.json();return {status:r.status,body:b};}
const id='prj_BhQKEUaYGOYau3H3GHG4uXuD5lZE';
const p=await get('/v9/projects/'+id);if(p.body.id!==id||p.body.name!=='trainer-app')throw Error('Project gate failed');
const configs=await get('/v2/integrations/configurations',{view:'account'});
const rows=configs.body.configurations??[];
const safe={checkedAt:new Date().toISOString(),readOnly:true,changed:false,project:'trainer-app',integrations:{status:configs.status,configurations:rows.map(x=>({name:x.integration?.name??x.slug??null,projects:x.projects??[],integrationId:x.integrationId,installationType:x.installationType}))},backendUrlChecks:[]};
for(const e of p.body.env??[]){if(e.key!=='VITE_SUPABASE_URL')continue;const r=await get('/v1/projects/'+id+'/env/'+encodeURIComponent(e.id));let ref=null;if(typeof r.body.value==='string'){try{const host=new URL(r.body.value).hostname;ref=/^[a-z]{20}\.supabase\.co$/.test(host)?host.split('.')[0]:null}catch{}}safe.backendUrlChecks.push({target:e.target,gitBranch:e.gitBranch??null,type:e.type,http:r.status,valueAvailable:typeof r.body.value==='string'&&!!r.body.value,knownSupabaseRef:ref});}
writeFileSync('supabase/attestation/evidence/backup_restore_20261020/trainer-app-nested-check.json',JSON.stringify(safe,null,2));console.log(JSON.stringify(safe,null,2));
