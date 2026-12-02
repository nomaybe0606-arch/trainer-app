import {execFileSync} from 'node:child_process';import fs from 'node:fs';import assert from 'node:assert/strict';
const binary=process.env.COACHFLOW_TEST_PSQL??'output/release-review-20261025/tools/pgsql/bin/psql.exe';
const args=['-X','-qAt','-h','127.0.0.1','-p','55439','-U','postgres','-d','coachflow_ai_store_test','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose'];
export const literal=v=>v===null||v===undefined?'NULL':typeof v==='boolean'?String(v):typeof v==='number'?String(v):typeof v==='object'?"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb":"'"+String(v).replaceAll("'","''")+"'";
export function sql(query){return execFileSync(binary,args,{input:query,encoding:'utf8',windowsHide:true,stdio:['pipe','pipe','pipe'],maxBuffer:30e6}).trim();}
export function resetLocalAiDatabase(){
 assert(fs.existsSync(binary),'Set COACHFLOW_TEST_PSQL to a PostgreSQL psql executable');
 const admin=args.map(a=>a==='coachflow_ai_store_test'?'postgres':a),identity=execFileSync(binary,admin,{input:'select host(inet_server_addr())||\':\'||inet_server_port();',encoding:'utf8',windowsHide:true}).trim();assert.equal(identity,'127.0.0.1:55439');
 execFileSync(binary,admin,{input:'drop database if exists coachflow_ai_store_test with(force); create database coachflow_ai_store_test;',stdio:['pipe','pipe','pipe'],windowsHide:true});
 const bootstrap=fs.readFileSync(new URL('./localAiSqlBootstrap.sql',import.meta.url),'utf8').replace(/create role (anon|authenticated|service_role)( bypassrls)?;/g,(_s,role,extra)=>`do $$begin if not exists(select 1 from pg_roles where rolname='${role}') then create role ${role}${extra??''};end if;end$$;`);
 sql(bootstrap+fs.readFileSync('supabase/migrations/20261130120000_ai_beta_state.sql','utf8')+fs.readFileSync('supabase/migrations/20261203010000_ai_relational_store.sql','utf8'));
}
export const localRpc={async rpc(name,args){assert(/^coachflow_ai_[a-z_]+$/.test(name),'Local AI RPC whitelist');try{return{data:JSON.parse(sql('select to_jsonb(public.'+name+'('+Object.entries(args).map(([k,v])=>k+'=>'+(['p_entities','p_step_keys'].includes(k)?'ARRAY['+v.map(literal).join(',')+']::text[]':literal(v))).join(',')+'));')),error:null};}catch(e){const stderr=e.stderr?.toString()??'';return{data:null,error:{code:/ERROR:\s+([A-Z0-9]{5}):/.exec(stderr)?.[1]??'TEST_SQL',message:stderr.split('\n').slice(0,2).join(' ')}};}}};
