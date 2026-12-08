import {createHash} from 'node:crypto';
import {loadMigrations} from '../lib/migrations.mjs';
export const applicationSchemas=['public','coachflow_private','supabase_migrations','coachmode_billing'];
export const managedSchemas=['auth','storage'];
export const ignoredManagedTables=new Set(['auth.schema_migrations','storage.migrations']);
export const needsExplicitPlatformTransfer=t=>Number(t.count)>0&&['vault','cron','net','supabase_functions','pgsodium_masks'].includes(t.schema)&&!(t.schema==='supabase_functions'&&t.name==='migrations');
export const qi=value=>'"'+value.replaceAll('"','""')+'"';
export const literal=value=>"'"+String(value).replaceAll("'","''")+"'";
export const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const tableSql=t=>qi(t.schema)+'.'+qi(t.name);
export function rowSummarySql(t){const columns=t.columns.map(c=>qi(c.name)).join(',');return `SELECT count(*)::text AS count,md5(coalesce(string_agg(md5(to_jsonb(r)::text),'' ORDER BY md5(to_jsonb(r)::text)),'')) AS checksum FROM (SELECT ${columns} FROM ${tableSql(t)}) r`;}
export async function inventory(client,expected){
 await client.query("SET TIME ZONE 'UTC';SET datestyle='ISO, YMD';SET search_path=public,pg_catalog");
 const tables=(await client.query(`SELECT n.nspname schema,c.relname name,c.relrowsecurity rls,c.relforcerowsecurity force_rls,
 coalesce((SELECT jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'required',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum) FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),'[]') columns
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN('r','p') AND n.nspname=ANY($1) ORDER BY 1,2`,[applicationSchemas.concat(managedSchemas)])).rows;
 for(const table of tables){const shape=expected?.tables.find(t=>t.schema===table.schema&&t.name===table.name);Object.assign(table,(await client.query(rowSummarySql(shape??table))).rows[0]);}
 const migrations=(await client.query('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version')).rows.map(r=>r.version);
 const metadata=(await client.query(`SELECT jsonb_build_object(
 'columnAcl',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',c.oid::regclass::text,'column',a.attname,'grants',coalesce((SELECT jsonb_agg(x::text ORDER BY x::text) FROM unnest(coalesce(a.attacl,'{}'::aclitem[])) x),'[]')) ORDER BY c.oid::regclass::text,a.attnum),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid WHERE n.nspname=ANY($1) AND c.relkind IN('r','p') AND a.attnum>0 AND NOT a.attisdropped),
 'schemaAcl',(SELECT jsonb_agg(jsonb_build_object('schema',nspname,'owner',pg_get_userbyid(nspowner),'grants',(SELECT jsonb_agg(x::text ORDER BY x::text) FROM unnest(coalesce(nspacl,acldefault('n',nspowner))) x)) ORDER BY nspname) FROM pg_namespace WHERE nspname=ANY($1)),
 'indexes',(SELECT coalesce(jsonb_agg(jsonb_build_object('schema',schemaname,'table',tablename,'name',indexname,'definition',indexdef) ORDER BY schemaname,tablename,indexname),'[]') FROM pg_indexes WHERE schemaname=ANY($1)),
 'policies',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY schemaname,tablename,policyname),'[]') FROM pg_policies p WHERE schemaname=ANY($1)),
 'functions',(SELECT coalesce(jsonb_agg(jsonb_build_object('signature',p.oid::regprocedure::text,'definition',pg_get_functiondef(p.oid),'owner',pg_get_userbyid(p.proowner),'grants',(SELECT jsonb_agg(x::text ORDER BY x::text) FROM unnest(coalesce(p.proacl,acldefault('f',p.proowner))) x)) ORDER BY n.nspname,p.oid::regprocedure::text),'[]') FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=ANY($1) AND p.prokind='f' AND NOT EXISTS(SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')),
 'constraints',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',c.conrelid::regclass::text,'name',c.conname,'valid',c.convalidated,'definition',pg_get_constraintdef(c.oid)) ORDER BY c.conrelid::regclass::text,c.conname),'[]') FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname=ANY($1)),
 'triggers',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,'name',t.tgname,'definition',pg_get_triggerdef(t.oid)) ORDER BY t.tgrelid::regclass::text,t.tgname),'[]') FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND n.nspname=ANY($1) AND NOT(t.tgname='cf_transfer_freeze' AND t.tgfoid=coalesce(to_regprocedure('coachflow_migration_control.reject_source_writes()')::oid,0::oid))),
 'authApplicationTriggers',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',t.tgrelid::regclass::text,'name',t.tgname,'definition',pg_get_triggerdef(t.oid),'enabled',t.tgenabled) ORDER BY t.tgrelid::regclass::text,t.tgname),'[]') FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace fn ON fn.oid=p.pronamespace WHERE NOT t.tgisinternal AND n.nspname='auth' AND fn.nspname=ANY($1)),
 'tableAcl',(SELECT coalesce(jsonb_agg(jsonb_build_object('table',c.oid::regclass::text,'owner',pg_get_userbyid(c.relowner),'grants',(SELECT jsonb_agg(x::text ORDER BY x::text) FROM unnest(coalesce(c.relacl,acldefault('r',c.relowner))) x)) ORDER BY c.oid::regclass::text),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY($1) AND c.relkind IN('r','p'))
 ) value`,[applicationSchemas])).rows[0].value;
 const platformTables=(await client.query(`SELECT n.nspname schema,c.relname name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN('r','p') AND n.nspname NOT LIKE 'pg_%' AND n.nspname<>'information_schema' AND n.nspname<>ALL($1) ORDER BY 1,2`,[applicationSchemas.concat(managedSchemas,'coachflow_migration_control')])).rows;
 for(const table of platformTables)table.count=(await client.query(`SELECT count(*)::text n FROM ${tableSql(table)}`)).rows[0].n;
 const extensions=(await client.query('SELECT extname name,extversion version,nspname schema FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace ORDER BY extname')).rows;
 return{postgres:(await client.query('SHOW server_version')).rows[0].server_version,tables,migrations,extensions,metadata,metadataSha256:digest(metadata),platformTables};
}
export function assertM46(state){
 if(Number(state.postgres.split('.')[0])!==17)throw Error('PostgreSQL 17 required for M46 migration');
 // Preserve verification/restoration of immutable M46 archives after M47 rollout.
 if(![46,47].includes(state.migrations.length)||JSON.stringify(state.migrations)!==JSON.stringify(loadMigrations().slice(0,state.migrations.length).map(m=>m.version)))throw Error('Expected exact supported M46/M47 migration ledger');
 if(state.tables.filter(t=>t.schema==='public').length!==43)throw Error('Expected all 43 M46 public tables');
}
export function compareInventory(source,target){
 const errors=[];
 for(const t of source.tables.filter(t=>!ignoredManagedTables.has(t.schema+'.'+t.name))){const actual=target.tables.find(a=>a.schema===t.schema&&a.name===t.name);if(!actual){errors.push('Missing table '+t.schema+'.'+t.name);continue;}if(t.count!==actual.count||t.checksum!==actual.checksum)errors.push('Data mismatch '+t.schema+'.'+t.name);if(applicationSchemas.includes(t.schema)&&(t.rls!==actual.rls||t.force_rls!==actual.force_rls))errors.push('RLS mismatch '+t.name);}
 if(JSON.stringify(source.migrations)!==JSON.stringify(target.migrations))errors.push('Migration ledger mismatch');
 if(source.metadataSha256!==target.metadataSha256)for(const name of Object.keys(source.metadata)){if(JSON.stringify(source.metadata[name])!==JSON.stringify(target.metadata[name])){const a=source.metadata[name],b=target.metadata[name];const sample=Array.isArray(a)?a.find(x=>!b.some(y=>JSON.stringify(y)===JSON.stringify(x))):null;errors.push('Metadata mismatch '+name+(sample?' '+(sample.signature??sample.table??sample.tablename??''):''));}}
 return errors;
}
