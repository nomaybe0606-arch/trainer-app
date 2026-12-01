import {randomBytes,createHash} from 'node:crypto';
import type {ProviderRequest} from '../contracts.ts';
/** Per-call reversible pseudonyms exist only in server memory; the map is never sent or logged. */
export function privateProviderBoundary(request:Readonly<ProviderRequest>,identities:readonly string[]){
 const encoded:ProviderRequest=structuredClone(request),reverse=new Map<string,string>(),forward=new Map<string,string>();let sequence=0;const nonce=randomBytes(6).toString('hex');
 const token=(value:string)=>{let t=forward.get(value);if(!t){t=`CF_PRIVATE_${nonce}_${++sequence}_X`;forward.set(value,t);reverse.set(t,value);}return t;};
 const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const additional:string[]=[];
 const collect=(v:unknown)=>{if(!v||typeof v!=='object')return;const reference=v as {clientId?:unknown;quote?:unknown;name?:unknown};if(typeof reference.clientId==='string'&&typeof reference.quote==='string'&&typeof reference.name==='string')additional.push(...reference.quote.split(/\s+/),...reference.name.split(/\s+/));for(const [k,value]of Object.entries(v)){if(['first_name','last_name','firstName','lastName','phone','email'].includes(k)){const text=typeof value==='string'?value:(value as {value?:unknown})?.value;if(typeof text==='string'&&text.trim())additional.push(text);}else if(value&&typeof value==='object')collect(value);}};
 collect(request.contextBlocks);collect(request.dialogue);
 for(const message of [request.message,...request.dialogue])for(const m of message.text.matchAll(/клиент[ауеом]*\s*[:.,-]?\s*(?:зовут\s+)?(\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+)?)/gu))additional.push(...m[1].split(/\s+/));
 const names=[...new Set([...identities,...additional,...request.context.clients.flatMap(c=>c.alias.split(/\s+/))])].filter(s=>s.trim().length>1).sort((a,b)=>b.length-a.length);
 const replace=(s:string)=>{
  for(const name of names)s=s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`,'giu'),m=>token(m));
  s=s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/giu,m=>token(m));
  s=s.replace(/(?<![\d-])(?:\+7|8)[\s(.-]*\d{3}[\s).-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?!\d)/g,m=>token(m));
  // Capture a new client's name before it has a database row. No LLM is used to sanitize identity.
  s=s.replace(/(клиент[ауеом]*\s*[:.,-]?\s*(?:зовут\s+)?)(\p{Lu}\p{Ll}+(?:\s+\p{Lu}\p{Ll}+)?)/gu,(_m,prefix,name)=>prefix+token(name));
  return s;
 };
 const walk=(v:unknown,fn:(s:string)=>string):unknown=>typeof v==='string'?fn(v):Array.isArray(v)?v.map(x=>walk(x,fn)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x,fn)])):v;
 // Do not redact protocol/policy/catalog; scope and free text contain the personal data.
 encoded.message=walk(encoded.message,replace) as ProviderRequest['message'];encoded.dialogue=walk(encoded.dialogue,replace) as ProviderRequest['dialogue'];
 encoded.context=walk(encoded.context,replace) as ProviderRequest['context'];encoded.targets=walk(encoded.targets,replace) as ProviderRequest['targets'];
 encoded.contextBlocks=encoded.contextBlocks?.map(b=>['client','dialogue','methodology'].includes(b.kind)?(()=>{const content=walk(b.content,replace);return{...b,content,sha256:createHash('sha256').update(JSON.stringify({kind:b.kind,version:b.version,source:b.source,available:b.available,content,references:b.references})).digest('hex')};})():b);
 return{request:encoded,restore:(output:unknown)=>{
  const restore=(s:string)=>{for(const [t,value]of reverse)s=s.split(t).join(value);return s;};
  if(typeof output==='string'){try{return walk(JSON.parse(output),restore);}catch{return restore(output);}}
  return walk(output,restore);
 }};
}
