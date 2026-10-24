import {writeFileSync,readFileSync} from 'node:fs';
import {connect,decrypt,seal,EVIDENCE,TARGET} from './lib/coachflow-restore-access.mjs';
const qi=x=>'"'+x.replaceAll('"','""')+'"';let client;
try{
 const cutover=JSON.parse(readFileSync(EVIDENCE+'/restored-cutover.json','utf8'));if(cutover.targetRef!==TARGET||!cutover.status.startsWith('PASS'))throw Error('Cutover proof gate failed');
 const source=decrypt('backup-manifest'),access=await connect('target');client=access.client;
 const tables=source.tables.filter(t=>['auth','public'].includes(t.schema)),checks=[];
 await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
 for(const t of tables){const{rows:[r]}=await client.query(`SELECT count(*)::int AS count,md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) AS digest FROM ${qi(t.schema)}.${qi(t.name)} t`);checks.push({schema:t.schema,table:t.name,status:r.count===t.count&&r.digest===t.digest?'PASS':'FAIL'});}
 const {rows:[betaCounts]}=await client.query("SELECT count(*)::int AS n FROM public.clients WHERE trainer_id='2e4e401d-e804-438e-ad89-40d616e3dda4' AND is_active");
 await client.query("SELECT set_config('request.jwt.claim.sub','2e4e401d-e804-438e-ad89-40d616e3dda4',true);SET LOCAL ROLE authenticated");
 const {rows:[ent]}=await client.query('SELECT public.get_my_entitlement() AS value');
 const {rows:roster}=await client.query('SELECT * FROM public.list_my_clients()');
 const value=ent.value,betaRights=value.plan==='pro'&&value.source==='beta'&&value.trial_started_at===null&&value.trial_ends_at===null;
 const betaRoster=roster.length===betaCounts.n&&roster.every(c=>!c.access_locked);
 await client.query('ROLLBACK');
 const pass=checks.every(c=>c.status==='PASS')&&betaRights&&betaRoster;
 const result={status:pass?'PASS':'FAIL',targetRef:TARGET,at:new Date().toISOString(),originalAuthAndAppTables:checks,originalDataUnchanged:checks.every(c=>c.status==='PASS'),betaRPCProWithoutTrial:betaRights,betaAllActiveClientsAccessible:betaRoster,realAccountLoginPerformed:false,sourceTouched:false};
 writeFileSync(EVIDENCE+'/restored-cutover-data.json',JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,originalTables:checks.length,failures:checks.filter(c=>c.status!=='PASS'),betaRPCProWithoutTrial:betaRights,betaAllActiveClientsAccessible:betaRoster}));if(!pass)process.exitCode=1;
}catch(e){await client?.query('ROLLBACK').catch(()=>{});seal('cutover-data-failure',{message:e.message,code:e.code});console.log(JSON.stringify({status:'FAIL cutover data verification',code:e.code??e.name,detailsEncrypted:true}));process.exitCode=1;}finally{await client?.end().catch(()=>{});}
