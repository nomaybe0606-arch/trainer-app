import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {loadMigrations} from '../lib/migrations.mjs';
const state=JSON.parse(await readFile(process.argv[2]??'output/timeweb-m46/m46-schema-inventory.json','utf8'));
if(state.tables.filter(t=>t.schema==='public').length!==43||![46,47].includes(state.migrations.length))throw Error('Verified M46/M47 inventory required');
const schemas=['public','coachflow_private','supabase_migrations',...(state.migrations.length>=47?['coachmode_billing']:[])];
const manifest={format:2,mode:'copy-not-move',architecture:'official-self-hosted-supabase',schemaVersion:state.migrations.length,postgresMajor:17,
 canonicalMigrations:loadMigrations().slice(0,state.migrations.length).map(m=>({version:m.version,sha256:createHash('sha256').update(m.sql).digest('hex')})),
 applicationSchemas:schemas,
 applicationTables:state.tables.filter(t=>schemas.includes(t.schema)).map(t=>t.schema+'.'+t.name),
 managedSchemas:['auth','storage'],managedTablePolicy:'Discover and copy all source tables and columns; preflight target compatibility; preserve UUID/password hashes',
 managedSystemHistory:['auth.schema_migrations','storage.migrations'],managedSystemHistoryPolicy:'Retain in full encrypted archive; do not overwrite target service migration versions',
 fullArchivePolicy:'All schemas and platform metadata retained in full.dump.aes; platform runtime configuration is reviewed/regenerated, not blindly activated',
 authSessionPolicy:'Auth data archived/copied; new JWT keys require re-authentication',
 writer:'relational-only',legacyAi:'immutable-copy-only; never call legacy import or initialize/reset budget/credits',
 restorePolicy:'empty identity-marked target only; single transaction; data checksums before commit; exact owners/ACL; metadata comparison; refuse duplicate imports'};
await writeFile('supabase/timeweb/copy-manifest.json',JSON.stringify(manifest,null,2)+'\n');
console.log(`M${state.migrations.length} manifest generated: 43 public tables, all application schemas and exact canonical migration hashes.`);
