import {stat,statfs} from 'node:fs/promises';import {resolve} from 'node:path';
import {connect} from '../timeweb/migrate.mjs';
export function requiredCapacity(databaseBytes,storageBytes=0n){
 const db=BigInt(databaseBytes),storage=BigInt(storageBytes);if(db<0n||storage<0n)throw Error('Negative archive size');
 return 4n*1024n**3n+512n*1024n**2n+8n*db+2n*storage;
}
export async function checkCapacity(){
 const stack=process.env.COACHFLOW_STACK;if(stack!=='/opt/coachmode/production-ready')throw Error('Explicit production directory required');
 const db=await connect(process.env.SOURCE_DATABASE_URL);
 try{
  if((await db.query('SELECT id FROM coachflow_migration_control.identity')).rows[0]?.id!=='beget-coachmode-production')throw Error('Wrong source identity');
  const size=(await db.query('SELECT pg_database_size(current_database())::text n')).rows[0].n;
  const storage=process.env.COACHFLOW_STORAGE_ARCHIVE?(await stat(process.env.COACHFLOW_STORAGE_ARCHIVE,{bigint:true})).size:0n;
  const fs=await statfs(stack+'/backups',{bigint:true}),available=fs.bavail*fs.bsize,required=requiredCapacity(size,storage);
  if(available<required)throw Error('Backup refused: insufficient free space for temporary files and 4 GiB safety margin');
  return{databaseMiB:Number(BigInt(size)/1024n**2n),availableMiB:Number(available/1024n**2n),requiredMiB:Number(required/1024n**2n)};
 }finally{await db.end();}
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename))console.log(JSON.stringify(await checkCapacity()));
