import https from 'node:https';
import {readFileSync,existsSync,createReadStream,statSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve('output/android-ota');
const server=https.createServer({pfx:readFileSync(root+'/keys/test-https.p12'),passphrase:readFileSync(root+'/keys/test-https-password','utf8')},(request,response)=>{
 const path=new URL(request.url,'https://127.0.0.1:48761').pathname;
 response.setHeader('Access-Control-Allow-Origin','https://localhost');response.setHeader('Cache-Control','no-store');
 if(request.method==='OPTIONS'){response.writeHead(204,{'Access-Control-Allow-Methods':'GET,OPTIONS'});response.end();return;}
 if(request.method!=='GET'){response.writeHead(405);response.end();return;}
 if(path==='/health'){response.writeHead(200,{'Content-Type':'application/json'});response.end(JSON.stringify({app:'CoachFlow Test',channel:'coachflow-test',local_only:true}));return;}
 const permitted=path==='/channels/coachflow-test.json'||/^\/bundles\/cf-[a-zA-Z0-9-]{8,90}\.zip$/.test(path);
 if(!permitted){response.writeHead(404);response.end();return;}
 const file=resolve(root,'channel','.'+path);
 if(!file.startsWith(root+'/')&&!file.startsWith(root+'\\')){response.writeHead(403);response.end();return;}
 if(!existsSync(file)){response.writeHead(404);response.end();return;}
 response.writeHead(200,{'Content-Type':path.endsWith('.zip')?'application/zip':'application/json','Content-Length':statSync(file).size});createReadStream(file).pipe(response);
});
server.listen(48761,'127.0.0.1',()=>console.log('CoachFlow Test OTA: https://127.0.0.1:48761 (local only; no cloud account)'));
process.on('SIGINT',()=>server.close(()=>process.exit(0)));

export {server};
