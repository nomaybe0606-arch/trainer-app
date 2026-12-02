import type {ServerResponse} from 'node:http';
/** Disconnecting a subscriber does not abort generation, accounting or the durable checkpoint. */
export function streamResponse(res:ServerResponse){
 let closed=false,sentLength=0;res.statusCode=200;res.setHeader('Content-Type','text/event-stream; charset=utf-8');res.setHeader('Cache-Control','no-store, no-transform');res.setHeader('X-Accel-Buffering','no');res.flushHeaders();
 const send=(event:unknown)=>{if(closed||res.destroyed||res.writableEnded)return;try{if(res.writableLength>65536){closed=true;res.end();return;}res.write('data: '+JSON.stringify(event)+'\n\n');}catch{closed=true;}};
 const timer=setInterval(()=>send({type:'heartbeat'}),10000);timer.unref();const disconnected=()=>{closed=true;clearInterval(timer);};res.once('close',disconnected);res.once('error',disconnected);
 send({type:'start'});
 return{onPreview:(text:string)=>{if(text.length>sentLength){send({type:'delta',text:text.slice(sentLength)});sentLength=text.length;}},finish:(value:unknown)=>{clearInterval(timer);send({type:'result',value});if(!res.destroyed&&!res.writableEnded)res.end();},fail:(message:string)=>{clearInterval(timer);send({type:'error',message});if(!res.destroyed&&!res.writableEnded)res.end();}};
}
