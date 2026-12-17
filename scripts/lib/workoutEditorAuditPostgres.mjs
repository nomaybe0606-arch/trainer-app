// Disposable local database for browser audit. A fixture HTTP adapter, not
// Supabase/PostgREST/Auth/RLS. Never reads environment files or existing clusters.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {createServer as netServer} from 'node:net';
import {mkdirSync,readFileSync,existsSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {randomUUID} from 'node:crypto';
import pg from '../../output/pro-trial-runtime/node_modules/pg/lib/index.js';
const run=(exe,args)=>new Promise((yes,no)=>{const p=spawn(exe,args,{windowsHide:true,stdio:['ignore','pipe','pipe']});let output='';p.stdout.on('data',b=>output+=b);p.stderr.on('data',b=>output+=b);p.on('error',no);p.on('exit',code=>{p.stdout.destroy();p.stderr.destroy();code===0?yes():no(Error(output.slice(-2000)));});});
export async function startAuditPostgres(out){
 const bin=resolve('output/pro-trial-runtime/node_modules/@embedded-postgres/windows-x64/native/bin');
 const data=resolve(out,'pg-'+randomUUID());assert(data.startsWith(resolve(out)+sep)&&!existsSync(data));mkdirSync(data);
 const port=await new Promise(r=>{const s=netServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
 let started=false,db,server;
 const close=async()=>{if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await db?.end();if(started){assert(data.startsWith(resolve(out)+sep)&&readFileSync(resolve(data,'PG_VERSION'),'utf8').trim()==='18');await run(resolve(bin,'pg_ctl.exe'),['-D',data,'-w','-m','fast','stop']);started=false;}return {stopped:true,data};};
 try{
  await run(resolve(bin,'initdb.exe'),['-D',data,'-U','postgres','-A','trust','--encoding=UTF8','--locale=C']);
  await run(resolve(bin,'pg_ctl.exe'),['-D',data,'-l',resolve(data,'server.log'),'-o',`-h 127.0.0.1 -p ${port}`,'-w','start']);started=true;
  db=new pg.Client({host:'127.0.0.1',port,user:'postgres',database:'postgres'});await db.connect();
  await db.query(`CREATE TABLE workouts(id text PRIMARY KEY, document jsonb NOT NULL);
   CREATE TABLE workout_exercises(id text PRIMARY KEY,workout_id text REFERENCES workouts,exercise_id text,notes text,document jsonb NOT NULL);
   CREATE TABLE workout_exercise_sets(id text PRIMARY KEY,workout_exercise_id text REFERENCES workout_exercises,set_number integer,weight numeric,reps integer,rpe numeric,variation_value text,completed boolean);`);
  server=createServer(async(req,res)=>{
   res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','Content-Type');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Content-Type','application/json');
   if(req.method==='OPTIONS'){res.end();return;}
   try{
    const url=new URL(req.url,'http://127.0.0.1');let body='';for await(const chunk of req)body+=chunk;const p=body?JSON.parse(body):{};
    if(url.pathname==='/reset'){
     await db.query('TRUNCATE workout_exercise_sets,workout_exercises,workouts');
     for(const w of p){await db.query('INSERT INTO workouts VALUES($1,$2)',[w.id,w]);for(const e of w.workout_exercises){await db.query('INSERT INTO workout_exercises VALUES($1,$2,$3,$4,$5)',[e.id,w.id,e.exercise_id,e.notes,e]);for(const s of e.workout_exercise_sets)await db.query('INSERT INTO workout_exercise_sets VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[s.id,e.id,s.set_number,s.weight,s.reps,s.rpe,s.variation_value,s.completed]);}}
    }else if(url.pathname==='/workout'){
     const w=(await db.query('SELECT document FROM workouts WHERE id=$1',[url.searchParams.get('id')])).rows[0].document;
     w.workout_exercises=(await db.query('SELECT * FROM workout_exercises WHERE workout_id=$1 ORDER BY id',[w.id])).rows.map(e=>({...e.document,exercise_id:e.exercise_id,notes:e.notes}));
     for(const e of w.workout_exercises)e.workout_exercise_sets=(await db.query('SELECT * FROM workout_exercise_sets WHERE workout_exercise_id=$1 ORDER BY set_number',[e.id])).rows.map(s=>({...s,weight:Number(s.weight),rpe:s.rpe==null?null:Number(s.rpe)}));
     res.end(JSON.stringify(w));return;
    }else if(url.pathname==='/write'){
     assert(['weight','reps','rpe','variation_value','completed'].includes(p.field));const r=await db.query(`UPDATE workout_exercise_sets SET ${p.field}=$1 WHERE id=$2 RETURNING id`,[p.value,p.id]);assert.equal(r.rowCount,1);
    }else if(url.pathname==='/replace'){
     await db.query('BEGIN');try{const r=await db.query("UPDATE workout_exercises SET exercise_id=$1,document=jsonb_set(document,'{exercise}',$2::jsonb) WHERE id=$3 RETURNING id",[p.exercise.id,p.exercise,p.id]);assert.equal(r.rowCount,1);if(p.clear)await db.query('UPDATE workout_exercise_sets SET variation_value=NULL WHERE workout_exercise_id=$1',[p.id]);await db.query('COMMIT');}catch(e){await db.query('ROLLBACK');throw e;}
    }else if(url.pathname==='/note'){
     await db.query('UPDATE workout_exercises SET notes=$1 WHERE id=$2',[p.notes,p.id]);
    }else if(url.pathname==='/revision'){
     await db.query("UPDATE workouts SET document=jsonb_set(document,'{edit_revision}',to_jsonb($2::text)) WHERE id=$1",[p.id,p.revision]);
    }else if(url.pathname==='/finish'){
     await db.query(`UPDATE workouts SET document=jsonb_set(document,'{status}','"completed"') WHERE id=$1`,[p.id]);
    }else throw Error('Unknown isolated endpoint');
    res.end('{}');
   }catch(e){res.statusCode=500;res.end(JSON.stringify({error:e.message}));}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  return {url:'http://127.0.0.1:'+server.address().port,close,inspect:async()=> (await db.query('SELECT * FROM workout_exercise_sets ORDER BY id')).rows};
 }catch(e){await close();throw e;}
}
