import assert from 'node:assert/strict';
export async function openTestDb(){
 if(process.env.COACHFLOW_TRIAL_TEST_PORT){
   const {default:pg}=await import('../output/pro-trial-runtime/node_modules/pg/lib/index.js');
   const config={host:'127.0.0.1',port:Number(process.env.COACHFLOW_TRIAL_TEST_PORT),user:'postgres',database:'postgres'};
   const client=new pg.Client(config);await client.connect();
   const marker=await client.query('SELECT token::text FROM public.coachflow_local_test_marker');
   assert.equal(marker.rows[0]?.token,process.env.COACHFLOW_TRIAL_TEST_TOKEN,'Must be a launcher-created disposable database');
   return {native:true,query:(sql,args)=>client.query(sql,args),exec:sql=>client.query(sql),close:()=>client.end(),
     newClient:async()=>{const c=new pg.Client(config);await c.connect();return c;}};
 }
 const {PGlite}=await import('../output/pro-trial-runtime/node_modules/@electric-sql/pglite/dist/index.js');
 const db=new PGlite();db.native=false;return db;
}
