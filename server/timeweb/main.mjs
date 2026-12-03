import {createCoachflowServer} from './host.mjs';
const port=Number(process.env.PORT??3000);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid PORT');
if(process.env.AI_BETA_ENABLED==='true'&&process.env.AI_STORAGE_MODE!=='relational')throw Error('Timeweb AI requires relational storage; legacy writer is forbidden');
const server=createCoachflowServer();
server.listen(port,'0.0.0.0',()=>console.log(JSON.stringify({event:'listening',port})));
let stopping=false;
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{
 if(stopping)return;stopping=true;
 server.close(()=>process.exit(0));
 // Allow existing durable operations to settle before the container is stopped.
 setTimeout(()=>process.exit(1),315000).unref();
});
