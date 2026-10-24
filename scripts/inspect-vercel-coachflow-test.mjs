import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const dir='output/release-operations-20261020/private/vercel';
const auth=JSON.parse(readFileSync(dir+'/auth.json','utf8'));
const config=JSON.parse(readFileSync(dir+'/config.json','utf8'));
if(!auth.token)throw Error('No authorized Vercel credential');
const endpoint=new URL('https://api.vercel.com/v9/projects');endpoint.searchParams.set('limit','100');if(config.currentTeam)endpoint.searchParams.set('teamId',config.currentTeam);
try{
 const r=await fetch(endpoint,{headers:{Authorization:'Bearer '+auth.token},redirect:'error'});if(!r.ok){console.log(JSON.stringify({authorized:false,httpStatus:r.status}));process.exitCode=1;}else{
  const j=await r.json();
  const projects=j.projects.filter(p=>/coach|trainer|test|delete/i.test(p.name)).map(p=>({id:p.id,name:p.name,framework:p.framework,productionAliases:p.targets?.production?.alias??[],latestDeploymentUrls:p.latestDeployments?.slice(0,2).map(d=>d.url)??[],gitLinked:!!p.link}));
  mkdirSync('supabase/attestation/evidence/backup_restore_20261020',{recursive:true});writeFileSync('supabase/attestation/evidence/backup_restore_20261020/vercel-project-inventory.json',JSON.stringify({checked_at:new Date().toISOString(),readOnly:true,authenticated:true,scopeTeamPresent:!!config.currentTeam,totalProjectCount:j.projects.length,candidates:projects,projectModified:false,deployed:false},null,2));
  console.log(JSON.stringify({authenticated:true,totalProjectCount:j.projects.length,candidates:projects},null,2));
 }
}catch(e){console.log(JSON.stringify({status:'BLOCKED',errorType:e.name,detailsSuppressed:true}));process.exitCode=1;}
