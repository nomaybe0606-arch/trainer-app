import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {connect,decrypt,seal,EVIDENCE,TARGET} from './lib/coachflow-restore-access.mjs';
const names=['replace_remaining_workout_sets_atomic','reschedule_workout_atomic','save_workout_plan_atomic'];
const normalize=s=>s.replace('CREATE OR REPLACE FUNCTION','CREATE FUNCTION').replace(/\$[a-zA-Z_0-9]*\$/g,'$BODY$').replace(/\s+/g,' ').trim().replace(/;$/,'');
let client;
try{
 const clean=JSON.parse(readFileSync(EVIDENCE+'/clean-test-baseline.json','utf8'));if(clean.targetRef!==TARGET||clean.sourceRecordsRetained)throw Error('Clean Test gate failed');
 const blocks=decrypt('backup-manifest').publicSchema.split(/^--\r?\n-- Name:/m),functions=[];
 for(const name of names){
  for(const [sourceName,targetName]of [[name+'_m32_base',name+'_m32_base'],[name,name+'_m37_base']]){
   const found=blocks.filter(b=>b.includes('\nCREATE FUNCTION public.'+sourceName+'('));if(found.length!==1)throw Error('Expected one actual source M32 function');
   const block=found[0],definition=block.slice(block.indexOf('CREATE FUNCTION public.'+sourceName+'(')).trim();
   if(!definition.endsWith(';'))throw Error('Incomplete source function definition');
   functions.push({sourceName,targetName,definition:definition.replace('CREATE FUNCTION public.'+sourceName+'(','CREATE OR REPLACE FUNCTION public.'+targetName+'(')});
  }
 }
 const access=await connect('target');client=access.client;
 const{rows:[empty]}=await client.query('SELECT count(*)::int AS n FROM auth.users');if(empty.n!==0)throw Error('Only clean Test may receive source function definitions');
 await client.query('BEGIN');
 for(const f of functions)await client.query(f.definition);
 const{rows:created}=await client.query("SELECT p.proname,pg_get_function_identity_arguments(p.oid) args,pg_get_functiondef(p.oid) definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=ANY($1::text[])",[functions.map(f=>f.targetName)]);
 if(created.length!==6)throw Error('Expected exactly six source-backed functions');
 const proof=[];
 for(const f of functions){
  const actual=created.find(x=>x.proname===f.targetName);if(normalize(f.definition)!==normalize(actual.definition)){seal('m32-definition-difference',{name:f.targetName,expected:normalize(f.definition),actual:normalize(actual.definition)});throw Error('Source function definition mismatch');}
  await client.query(`REVOKE ALL ON FUNCTION public.${f.targetName}(${actual.args}) FROM PUBLIC,anon,authenticated,service_role`);
  proof.push({name:f.targetName,definitionMatchesActualSource:true,sha256:createHash('sha256').update(normalize(actual.definition)).digest('hex'),directAPIExecuteRevoked:true});
 }
 await client.query("NOTIFY pgrst,'reload schema';COMMIT");
 const report={status:'PASS actual source M32 contract preserved under M37 guards',targetRef:TARGET,at:new Date().toISOString(),functions:proof,realSourceRowsReintroduced:false,sourceModified:false,explanation:'Production has three existing M32 wrappers and their *_m32_base implementations. Clean Test keeps those exact implementations under the M37 *_m37_base boundary so HTTP regressions exercise the actual production contract, not merely a canonical rebuild.'};
 writeFileSync(EVIDENCE+'/source-m32-contract.json',JSON.stringify(report,null,2));console.log(JSON.stringify({status:report.status,functions:proof.length,sourceDataCopied:false}));
}catch(e){await client?.query('ROLLBACK').catch(()=>{});seal('source-m32-contract-failure',{message:e.message,code:e.code});console.log(JSON.stringify({status:'FAIL source M32 contract preparation',code:e.code??e.name,detailsEncrypted:true}));process.exitCode=1;}finally{await client?.end().catch(()=>{});}
