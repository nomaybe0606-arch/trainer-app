/** SSE framing is independent of TCP chunks, including UTF-8 and CRLF boundaries. */
export async function readSse(body:ReadableStream<Uint8Array>,accept:(data:string)=>void){
 const reader=body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let line='',data:string[]=[],cr=false,bytes=0;
 const endLine=()=>{if(line===''){if(data.length)accept(data.join('\n'));data=[];}else if(line.startsWith('data:'))data.push(line.slice(5).replace(/^ /,''));line='';};
 const consume=(text:string)=>{for(const char of text){if(cr){cr=false;if(char==='\n')continue;}if(char==='\r'){endLine();cr=true;}else if(char==='\n')endLine();else line+=char;if(line.length>262144)throw Error('Oversized SSE event');}};
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2_000_000)throw Error('Oversized provider stream');consume(decoder.decode(value,{stream:true}));}consume(decoder.decode());if(line||data.length)throw Error('Unterminated SSE event');}catch(e){await reader.cancel().catch(()=>undefined);throw e;}finally{reader.releaseLock();}
}
/** Extract only a root answer/question string. Never send model JSON or reasoning to the UI.
 * This is a preview, NOT JSON repair or final validation. Incomplete escapes are withheld. */
export function partialAnswer(json:string):string{
 let i=0,depth=0,key:string|null=null,expectKey=false;
 while(i<json.length){const c=json[i++];if(c==='{'||c==='['){depth++;if(c==='{'&&depth===1)expectKey=true;}else if(c==='}'||c===']')depth--;else if(c===','&&depth===1){expectKey=true;key=null;}
  else if(c==='"'){
   let value='',complete=false;
   while(i<json.length){const ch=json[i++];if(ch==='"'){complete=true;break;}if(ch==='\\'){if(i>=json.length)break;const esc=json[i++];if(esc==='u'){const hex=json.slice(i,i+4);if(!/^[a-f\d]{4}$/i.test(hex))break;value+=String.fromCharCode(parseInt(hex,16));i+=4;}else{const decoded:Record<string,string>={'"':'"','\\':'\\','/':'/','b':'\b','f':'\f','n':'\n','r':'\r','t':'\t'};if(!(esc in decoded))return '';value+=decoded[esc];}}else{if(ch<' ')return '';value+=ch;}}
   if(depth===1&&expectKey){if(!complete)return '';key=value;expectKey=false;while(/\s/.test(json[i]??'')&&i<json.length)i++;if(json[i++]!==':')return '';}
   else if(depth===1&&(key==='answer'||key==='question'))return value;
  }
 }return '';
}
