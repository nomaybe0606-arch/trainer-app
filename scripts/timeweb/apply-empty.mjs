import {loadMigrations} from '../lib/migrations.mjs';
import {connect} from './migrate.mjs';
const targetId=process.argv[2];if(!targetId)throw Error('Target identity required');
const db=await connect(process.env.TARGET_DATABASE_URL);
try{
 await db.query('BEGIN');
 if((await db.query('SELECT id FROM coachflow_migration_control.identity')).rows[0]?.id!==targetId)throw Error('Target identity mismatch');
 if((await db.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname IN('public','coachflow_private','supabase_migrations')")).rows[0].n!==0||(await db.query('SELECT count(*)::int n FROM auth.users')).rows[0].n!==0)throw Error('Empty isolated target required; never replay M1–M46 on imported data');
 if(!(await db.query('SHOW server_version')).rows[0].server_version.startsWith('17.'))throw Error('PostgreSQL 17 required');
 await db.query('GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon,authenticated,service_role');
 await db.query('CREATE SCHEMA supabase_migrations;CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY,name text,statements text[])');
 for(const m of loadMigrations()){await db.query(m.sql);await db.query('INSERT INTO supabase_migrations.schema_migrations VALUES($1,$2,$3)',[m.version,m.filename,[m.sql]]);}
 await db.query('COMMIT');console.log('PASS M46 applied only to empty identity-marked rehearsal target. This database cannot now be used as an empty import target.');
}catch(e){await db.query('ROLLBACK');throw e;}finally{await db.end();}
