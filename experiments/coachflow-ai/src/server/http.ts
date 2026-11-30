import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import type { CoachTurn } from '../contracts.ts';
import { AccessDenied } from './ports.ts';
import type { Authenticator } from './ports.ts';
import type { SecureAssistantService } from './service.ts';
async function jsonBody(request:IncomingMessage):Promise<unknown>{
  let body='';for await(const part of request){body+=part.toString();if(Buffer.byteLength(body)>65536)throw Error('Body too large');}
  return JSON.parse(body||'{}');
}
/** Local research service. No CORS, no client-supplied principal, no public bind. */
export function createAiHttpServer(service:SecureAssistantService,auth:Authenticator){
  return createServer(async(request,response)=>{
    response.setHeader('Content-Type','application/json; charset=utf-8');response.setHeader('Cache-Control','no-store');
    try{
      const principal=await auth.authenticate(request.headers.authorization);
      const path=request.url?.split('?')[0]??'';let result:unknown;
      if(path==='/ai/conversations'&&request.method==='POST'){
        const body=await jsonBody(request);if(!body||typeof body!=='object'||Object.keys(body).length)throw Error('Empty body required');
        result=await service.create(principal);
      }else{
        const match=/^\/ai\/conversations\/([a-zA-Z0-9-]+)(?:\/(turns|versions))?$/.exec(path);
        if(!match){response.statusCode=404;response.end(JSON.stringify({error:'not_found'}));return;}
        if(request.method==='GET'&&!match[2])result=await service.snapshot(principal,match[1]);
        else if(request.method==='GET'&&match[2]==='versions')result=await service.versions(principal,match[1]);
        else if(request.method==='POST'&&match[2]==='turns')result=await service.turn(principal,match[1],await jsonBody(request) as CoachTurn);
        else{response.statusCode=405;response.end(JSON.stringify({error:'method_not_allowed'}));return;}
      }
      response.end(JSON.stringify(result));
    }catch(e){response.statusCode=e instanceof AccessDenied?403:400;response.end(JSON.stringify({error:e instanceof AccessDenied?'access_denied':'request_rejected'}));}
  });
}
