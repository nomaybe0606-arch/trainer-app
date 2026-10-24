import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';

const dir='supabase/attestation/evidence/backup_restore_20261020';
const input=JSON.parse(readFileSync(dir+'/restore-readiness.json','utf8').replace(/^\uFEFF/,''));
const checks=[];
const check=(condition,label)=>{assert.ok(condition,label);checks.push({label,status:'PASS'});};
const source=input.projects.find(p=>p.ref==='hcmkxgdavtxeeekvucis');
const target=input.projects.find(p=>p.ref==='njoazsdgeehxvaieyodw');
check(input.readOnly===true&&input.secretsOrUserRowsExported===false,'Inventory contains metadata only');
check(Boolean(source&&target&&source!==target),'Source and target are distinct exact approved refs');
const metadata=p=>Array.isArray(p.metadata)?p.metadata[0]:p.metadata;
const s=metadata(source),t=metadata(target);
check(s.pg_version.split('.')[0]==='17'&&t.pg_version.split('.')[0]==='17','Both servers support the prepared PG17 clients');
check(JSON.stringify(s.auth_columns)===JSON.stringify(t.auth_columns),'Auth column shapes match exactly');
check(JSON.stringify(s.extensions)===JSON.stringify(t.extensions),'Installed extension versions match exactly');
const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort();
check(files.length===37,'Local canonical migration set contains exactly M1-M37');
check(JSON.stringify(source.ledger)===JSON.stringify(files.slice(0,35).map(f=>f.split('_')[0])),'Production ledger is exactly canonical M1-M35');
check(s.storage_objects===0&&s.storage_buckets===0,'Source has no Storage objects requiring a separate file backup');
check(s.vault_secrets===0&&s.pgsodium_labels===0,'Source has no Vault rows or pgsodium encryption labels');
check(input.targetAuth.enabled_hooks.length===0,'Target Auth has no enabled outgoing hooks');
const unexpected=s.triggers.filter(x=>x.table_schema!=='storage'&&x.function_schema!=='public');
check(unexpected.length===0,'Inventoried source app/Auth triggers call only public app functions');
const report={checkedAt:new Date().toISOString(),status:'PASS metadata compatibility only',sourceRef:source.ref,targetRef:target.ref,checks,
  observations:{targetLedgerAbsent:target.ledger.length===0,managedStorageTriggerDefinitionsDiffer:JSON.stringify(s.triggers.filter(x=>x.table_schema==='storage'))!==JSON.stringify(t.triggers.filter(x=>x.table_schema==='storage'))},
  fullBackupCreated:false,restoreExecuted:false,targetQuarantined:false,productionDataCopied:false,
  nextRequiredGates:['Explicit privileged login approval accepted by automatic safety review','Verified source access and consistent encrypted full backup','Target Auth/API/realtime isolation before copying real rows','Transactional restore and count/digest/schema/ACL/RLS/RPC comparison','M36/M37 rehearsal and synthetic regressions','Removal of real copies and clean test baseline']};
writeFileSync(dir+'/restore-readiness-checks.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({status:report.status,checks:checks.length,targetLedgerAbsent:report.observations.targetLedgerAbsent,fullBackupCreated:false,restoreExecuted:false}));
