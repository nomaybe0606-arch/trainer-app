import {readFileSync,writeFileSync,readdirSync} from 'node:fs';import {createHash} from 'node:crypto';
const all=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort(),base=all.slice(0,35),pending=all.slice(35);if(pending.length!==2||!pending[0].endsWith('pro_trial_entitlements.sql')||!pending[1].endsWith('enforce_pro_trial_access.sql'))throw Error('Unexpected pending set');
const versions=base.map(f=>"'"+f.split('_')[0]+"'").join(',');let sql=`-- HOLD: prepared only, never executed on production. Requires separate cutover approval.
-- Run the entire file in one transaction only after verified backup/restore and closed old clients.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
LOCK TABLE supabase_migrations.schema_migrations IN EXCLUSIVE MODE;
DO $cf_preflight$
BEGIN
 IF (SELECT array_agg(version::text ORDER BY version) FROM supabase_migrations.schema_migrations)
    IS DISTINCT FROM ARRAY[${versions}]::text[] THEN RAISE EXCEPTION 'Expected exact M1-M35 ledger; stop without repair or replay'; END IF;
 IF to_regclass('public.trainer_entitlements') IS NOT NULL OR to_regnamespace('coachflow_private') IS NOT NULL THEN RAISE EXCEPTION 'Trial objects already present; inspect drift'; END IF;
 IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id='2e4e401d-e804-438e-ad89-40d616e3dda4'::uuid AND lower(email)='vlad06062001@mail.ru') THEN RAISE EXCEPTION 'Expected beta owner identity changed; stop'; END IF;
END $cf_preflight$;
`;
const manifest=[];for(const [i,f] of pending.entries()){const source=readFileSync('supabase/migrations/'+f,'utf8'),delimiter='$cf_release_source_'+i+'$';if(source.includes(delimiter))throw Error('Delimiter collision');const version=f.split('_')[0],name=f.slice(version.length+1,-4);manifest.push({file:f,sha256:createHash('sha256').update(source).digest('hex')});sql+='\n-- Exact canonical migration: '+f+'\n'+source+'\n';sql+=`INSERT INTO supabase_migrations.schema_migrations(version,name,statements) VALUES ('${version}','${name}',ARRAY[${delimiter}${source}${delimiter}]);\n`;}
sql+="\nNOTIFY pgrst, 'reload schema';\nCOMMIT;\n";const path='supabase/cutover/20261015120000_pro_trial_pending_apply.sql';if(process.argv.includes('--check')){if(readFileSync(path,'utf8')!==sql)throw Error('Prepared pending bundle differs');}else writeFileSync(path,sql);writeFileSync('output/release-preflight-20261015/pending-manifest.json',JSON.stringify({path,sha256:createHash('sha256').update(sql).digest('hex'),migrations:manifest,applied_to_production:false},null,2));console.log('Pending-only M36/M37 transaction prepared; no remote call');
