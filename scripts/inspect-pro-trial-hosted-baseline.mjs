import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {PGlite} from '../output/pro-trial-runtime/node_modules/@electric-sql/pglite/dist/index.js';
const target='njoazsdgeehxvaieyodw';
const sql=`SELECT jsonb_build_object(
 'tables',(SELECT jsonb_agg(jsonb_build_object('name',c.relname,'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity) ORDER BY c.relname) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p')),
 'columns',(SELECT jsonb_agg(jsonb_build_object('table',c.relname,'name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull,'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY c.relname,a.attnum) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname='public' AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped),
 'constraints',(SELECT jsonb_agg(jsonb_build_object('table',c.relname,'name',con.conname,'definition',pg_get_constraintdef(con.oid)) ORDER BY c.relname,con.conname) FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND con.contype<>'n'),
 'indexes',(SELECT jsonb_agg(jsonb_build_object('table',tablename,'name',indexname,'definition',indexdef) ORDER BY tablename,indexname) FROM pg_indexes WHERE schemaname='public'),
 'policies',(SELECT jsonb_agg(jsonb_build_object('table',tablename,'name',policyname,'permissive',permissive,'roles',roles,'command',cmd,'using',qual,'check',with_check) ORDER BY tablename,policyname) FROM pg_policies WHERE schemaname='public'),
 'functions',(SELECT jsonb_agg(jsonb_build_object('name',p.proname,'args',pg_get_function_identity_arguments(p.oid),'definition',pg_get_functiondef(p.oid),'auth_exec',has_function_privilege('authenticated',p.oid,'EXECUTE'),'anon_exec',has_function_privilege('anon',p.oid,'EXECUTE')) ORDER BY p.proname,pg_get_function_identity_arguments(p.oid)) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f'),
 'triggers',(SELECT jsonb_agg(jsonb_build_object('schema',n.nspname,'table',c.relname,'name',t.tgname,'definition',pg_get_triggerdef(t.oid)) ORDER BY n.nspname,c.relname,t.tgname) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND (n.nspname='public' OR (n.nspname='auth' AND c.relname='users')))
) AS catalog;`;
const cliArgs=['node_modules/supabase/dist/supabase.js','db','query','--linked','--project-ref',target,'--output','json',sql];
const raw=execFileSync(process.execPath,cliArgs,{encoding:'utf8',maxBuffer:5*1024*1024});
const actual=JSON.parse(raw).rows[0].catalog;
const db=new PGlite();
await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role BYPASSRLS;CREATE SCHEMA auth;CREATE SCHEMA extensions;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}',raw_app_meta_data jsonb DEFAULT '{}',created_at timestamptz DEFAULT now());
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA public,auth TO anon,authenticated,service_role;GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated,service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role;`);
const migrations=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')&&(process.argv.includes('--after-migrations')||f<'20260914120000')).sort();
for(const name of migrations)await db.exec(readFileSync('supabase/migrations/'+name,'utf8').replace(/CREATE EXTENSION IF NOT EXISTS "pgcrypto";/g,''));
const expected=(await db.query(sql)).rows[0].catalog;
const normalize=v=>typeof v==='string'?v.replace(/\s+/g,' ').trim():Array.isArray(v)?v.map(normalize):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])])):v;
const differences=[];
for(const category of Object.keys(expected)){
 const key=r=>[r.schema??'',r.table??'',r.name??'',r.args??''].join('|');
 const a=new Map((actual[category]??[]).map(r=>[key(r),normalize(r)])),e=new Map((expected[category]??[]).map(r=>[key(r),normalize(r)]));
 for(const k of new Set([...a.keys(),...e.keys()]))if(JSON.stringify(a.get(k))!==JSON.stringify(e.get(k)))differences.push({category,key:k,expected:e.get(k)??null,actual:a.get(k)??null});
}
const dir='supabase/attestation/evidence/pro_trial_hosted_20261013';mkdirSync(dir,{recursive:true});
const phase=process.argv.includes('--after-migrations')?'after':'before';
writeFileSync(dir+'/catalog-'+phase+'.json',JSON.stringify({target,checked_at:new Date().toISOString(),catalog:actual},null,2));
writeFileSync(dir+'/baseline-comparison'+(phase==='after'?'-after':'')+'.json',JSON.stringify({target,expected_migrations:migrations.length,expected_last:migrations.at(-1),differences},null,2));
console.log(JSON.stringify({not_null_comparison:"column attnotnull compared; PostgreSQL 18 pg_constraint n rows excluded for PostgreSQL 17 compatibility",target,expected_migrations:migrations.length,difference_count:differences.length,differences:differences.map(d=>({category:d.category,key:d.key}))},null,2));
if (process.argv.includes('--verify-proposal-locally')) { await db.exec(readFileSync('supabase/rehearsal/pro-trial-test/01_prepare_missing_m35.sql','utf8')); console.log('Prepared M35 transaction passed in isolated local baseline.'); }
await db.close();
