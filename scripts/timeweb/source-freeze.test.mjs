import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import pg from 'pg';
import {connect,cloudSourceRole} from './migrate.mjs';
const ref='hcmkxgdavtxeeekvucis',url='postgresql://cli_login_postgres.'+ref+':synthetic@aws-1-eu.pooler.supabase.com:5432/postgres';
test('source role is explicit, project-bound, and never applied to local targets',()=>{
 assert.equal(cloudSourceRole(url,ref),'postgres');assert.equal(cloudSourceRole(url,undefined),null);assert.equal(cloudSourceRole('postgresql://supabase_admin@127.0.0.1/postgres',ref),null);
 for(const [u,r]of [[url,'foreign'],[url.replace('cli_login_postgres.','other.'),ref],[url.replace('aws-1-eu.pooler.supabase.com','attacker.example'),ref]])assert.throws(()=>cloudSourceRole(u,r),/identity/);
});
test('pooler receives SET ROLE and read-only statements; failure closes connection',async()=>{
 const original=pg.Client,reference=process.env.COACHFLOW_CLOUD_SOURCE_REF,ca=process.env.PGSSLROOTCERT;let events=[],fail=false;
 pg.Client=class{async connect(){events.push('connect');}async query(sql){events.push(sql);if(fail)throw Error('synthetic denial');}async end(){events.push('end');}};
 process.env.COACHFLOW_CLOUD_SOURCE_REF=ref;delete process.env.PGSSLROOTCERT;
 try{
  await connect(url);assert.deepEqual(events,['connect','SET ROLE postgres','SET default_transaction_read_only=on']);
  events=[];fail=true;await assert.rejects(connect(url),/synthetic denial/);assert.equal(events.at(-1),'end');
  events=[];await assert.rejects(connect(url.replace('cli_login_postgres.','other.')),/identity/);assert.deepEqual(events,[]);
 }finally{pg.Client=original;if(reference===undefined)delete process.env.COACHFLOW_CLOUD_SOURCE_REF;else process.env.COACHFLOW_CLOUD_SOURCE_REF=reference;if(ca===undefined)delete process.env.PGSSLROOTCERT;else process.env.PGSSLROOTCERT=ca;}
});
test('freeze covers domain/Auth/Storage writes, guards vectors and active AI, and target omits freeze triggers',async()=>{
 const sql=await readFile('supabase/timeweb/freeze-source.sql','utf8');
 for(const phrase of ["n.nspname IN('public','coachflow_private','auth','storage')",'BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE','storage.buckets_vectors','storage.vector_indexes','AI operations must settle'])assert.ok(sql.includes(phrase));
 assert.match(sql,/IF EXISTS\(SELECT 1 FROM storage\.buckets_vectors\) OR EXISTS\(SELECT 1 FROM storage\.vector_indexes\)/);
 assert.match(sql,/BEGIN;/);assert.match(sql,/COMMIT;/);
 const code=await readFile('scripts/timeweb/migrate.mjs','utf8');assert.match(code,/cf_transfer_freeze/);assert.match(code,/sourceRole\)\{await client.query\('SET ROLE postgres'\)/);
});
