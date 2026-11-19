import assert from 'node:assert/strict';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { management,readSchema,TEST_REF,PRODUCTION_REF } from './lib/releaseM44Tools.mjs';
const out='output/m44-release-20261119';mkdirSync(out,{recursive:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const get=(url,headers={})=>{
 const result=JSON.parse(execFileSync('C:/Users/Владик/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/powershell/pwsh.exe',['-NoProfile','-NonInteractive','-File','scripts/lib/releaseM44Http.ps1'],{input:JSON.stringify({url,headers}),encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe'],maxBuffer:15e6,timeout:35000}));
 return{status:result.status,cache:result.cache,text:Buffer.from(result.bodyBase64,'base64').toString('utf8')};
};
const inventory=management({mode:'inventory'});assert.equal(inventory.length,2);
const query=`SELECT jsonb_build_object(
 'ledger',(SELECT jsonb_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations),
 'columns',(SELECT jsonb_agg(jsonb_build_object('table',table_name,'name',column_name,'type',data_type,'nullable',is_nullable,'default',column_default) ORDER BY table_name,ordinal_position) FROM information_schema.columns WHERE table_schema='public' AND table_name IN('workout_exercises','workout_exercise_sets','workout_template_exercises')),
 'functions',(SELECT jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'bodyMd5',md5(replace(p.prosrc,chr(13),'')),'acl',p.proacl::text,'securityDefiner',p.prosecdef,'config',p.proconfig,'anonExecute',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticatedExecute',has_function_privilege('authenticated',p.oid,'EXECUTE')) ORDER BY p.oid::regprocedure::text) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN('public','coachflow_private') AND p.prokind='f' AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')),
 'policyDigest',(SELECT md5(coalesce(string_agg(row_to_json(p)::text,'' ORDER BY schemaname,tablename,policyname),'')) FROM pg_policies p WHERE schemaname IN('public','coachflow_private')),
 'counts',jsonb_build_object('workouts',(SELECT count(*) FROM public.workouts),'exercises',(SELECT count(*) FROM public.workout_exercises),'sets',(SELECT count(*) FROM public.workout_exercise_sets),'templates',(SELECT count(*) FROM public.workout_template_exercises)),
 'state',jsonb_build_object('prepared',(SELECT count(*) FROM pg_prepared_xacts),'idleTransactions',(SELECT count(*) FROM pg_stat_activity WHERE state='idle in transaction'))
 ) state`;
const schemas={};for(const ref of [TEST_REF,PRODUCTION_REF])schemas[ref]=inventory.find(p=>p.id===ref)?.status==='ACTIVE_HEALTHY'?readSchema(ref,query)[0].state:{status:'BLOCKED',reason:'Project is not ACTIVE_HEALTHY; no SQL attempted'};
const root='https://trainer-app-umber.vercel.app',seen=new Set(),queue=['/'],assets=[];let combined='',buildId=null;
while(queue.length&&seen.size<20){const path=queue.shift();if(seen.has(path))continue;seen.add(path);const response=get(root+path);assert.equal(response.status,200,'Public production GET');const text=response.text;assets.push({path,sha256:hash(text),bytes:Buffer.byteLength(text),cacheControl:response.cache});combined+=text;
 for(const match of text.matchAll(/(?:src|href)="(\/assets\/[^"?#]+\.js)"/g))queue.push(match[1]);
 for(const match of text.matchAll(/["'](?:\.\/)?([A-Za-z0-9_-]+-[A-Za-z0-9_-]{6,}\.js)["']/g))queue.push('/assets/'+match[1]);
}
const version=get(root+'/app-version.json');if(version.status===200)buildId=JSON.parse(version.text).buildId;
const auth=JSON.parse(readFileSync('output/release-operations-20261020/private/vercel/auth.json','utf8')),config=JSON.parse(readFileSync('output/release-operations-20261020/private/vercel/config.json','utf8'));
const url=new URL('https://api.vercel.com/v9/projects/prj_BhQKEUaYGOYau3H3GHG4uXuD5lZE');if(config.currentTeam)url.searchParams.set('teamId',config.currentTeam);
const vr=get(url.href,{Authorization:'Bearer '+auth.token});const project=vr.status===200?JSON.parse(vr.text):{id:'prj_BhQKEUaYGOYau3H3GHG4uXuD5lZE',name:'trainer-app',unverified:true};assert.equal(project.name,'trainer-app');
const envNames=Object.keys(Object.fromEntries(readFileSync('.env','utf8').split(/\r?\n/).filter(l=>/^[A-Za-z_][A-Za-z0-9_]*=/.test(l)).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)])));
const result={checkedAt:new Date().toISOString(),readOnly:true,inventory,schemas,git:{branch:execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim(),head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()},productionWeb:{root,buildId,assets,refs:[...new Set([...combined.matchAll(/https:\/\/([a-z]{20})\.supabase\.co/g)].map(m=>m[1]))],features:{m44:combined.includes('workout_measurement_contract'),atomic:combined.includes('mutate_workout_atomic')}},vercel:{httpStatus:vr.status,verified:!project.unverified,id:project.id,name:project.name,rootDirectory:project.rootDirectory??null,productionBranch:project.link?.productionBranch??null,repository:project.link?.repo??null,targetId:project.targets?.production?.id??null,envMetadata:(project.env??[]).map(e=>({key:e.key,target:e.target,gitBranch:e.gitBranch??null})),gitConfig:JSON.parse(readFileSync('vercel.json','utf8')).git},localEnvKeys:envNames,m44Sha256:hash(readFileSync('supabase/proposals/exercise-measurements-20261119/M44.sql')),productionWrites:0};
writeFileSync(out+'/readonly-preflight.json',JSON.stringify(result,null,2));console.log(JSON.stringify({projects:inventory,ledgers:Object.fromEntries(Object.entries(schemas).map(([ref,s])=>[ref,s.ledger?.length??s.status])),productionBuildId:buildId,productionRefs:result.productionWeb.refs,vercelTarget:result.vercel.targetId,environmentKeys:envNames,productionWrites:0},null,2));
