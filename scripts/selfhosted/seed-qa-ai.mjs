import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {connect} from '../timeweb/migrate.mjs';
import {initialBetaState} from '../../experiments/coachflow-ai/src/beta/storage.ts';
import {stateMetadata} from '../../experiments/coachflow-ai/src/beta/records.ts';
assert.equal(process.env.COACHFLOW_PROJECT_ID,'beget-coachmode-qa');
assert.equal(new URL(process.env.TARGET_DATABASE_URL).hostname,'127.0.0.1');
const {owner}=JSON.parse(await readFile('/opt/coachmode/qa/synthetic-users.json','utf8'));
assert.ok(owner.email.endsWith('@example.invalid'));
const c=await connect(process.env.TARGET_DATABASE_URL);
try{
 await c.query('BEGIN');
 assert.equal((await c.query('SELECT id FROM coachflow_migration_control.identity')).rows[0].id,'beget-coachmode-qa');
 assert.equal((await c.query('SELECT email FROM auth.users WHERE id=$1',[owner.id])).rows[0].email,owner.email);
 assert.equal((await c.query('SELECT 1 FROM coachflow_ai_accounts WHERE trainer_id=$1',[owner.id])).rowCount,0,'Never reinitialize existing AI accounts or financial history');
 await c.query("INSERT INTO coachflow_ai_accounts(trainer_id,metadata,ceiling_micros,max_calls,mode,legacy_checksum) VALUES($1,$2,100000000,75,'relational','synthetic-new-qa-only')",[owner.id,stateMetadata(initialBetaState())]);
 await c.query('COMMIT');console.log('PASS new synthetic QA owner only; no legacy import, financial activation or credit replay');
}catch(e){await c.query('ROLLBACK');throw e;}finally{await c.end();}
