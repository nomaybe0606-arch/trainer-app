type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
/** Each document claims a private slot. Duplicated tabs copy, rather than share, drafts. */
export function createDraftSlots(tab?:Store){
 const claims=new Map<string,string>();
 const pointer=(base:string)=>'coachflowDraftPointer:'+base;
 function claim(base:string,storage:Store){
  const owned=claims.get(base);if(owned)return owned;
  let previous:string|null=null;try{previous=tab?.getItem(pointer(base))??null;}catch{/* no tab persistence */}
  let ambiguous=false;
  if(!previous){
   const full=storage as Storage,candidates:string[]=[];
   if(typeof full.length==='number'&&typeof full.key==='function')for(let i=0;i<full.length;i++){
    const k=full.key(i);if(!k?.startsWith(base+':draft:'))continue;
    try{const v=JSON.parse(storage.getItem(k)??'null');if(!v?.supersededBy&&(v?.dirty||v?.draft?.dirty))candidates.push(k);}catch{/* retained bytes remain available for review */}
   }
   // A cold PWA launch may lose sessionStorage. Recover only an unambiguous draft.
   // Several tabs are never arbitrarily merged or selected; their slots remain intact.
   if(candidates.length===1)previous=candidates[0];else ambiguous=candidates.length>1;
  }
  const source=previous??base,raw=ambiguous?null:storage.getItem(source),key=base+':draft:'+crypto.randomUUID();
  if(raw){const value=JSON.parse(raw);delete value.supersededBy;storage.setItem(key,JSON.stringify(value));storage.setItem(source,JSON.stringify({...value,supersededBy:key}));}
  tab?.setItem(pointer(base),key);claims.set(base,key);return key;
 }
 return{owned:(base:string)=>claims.get(base),read:(base:string,storage:Store)=>storage.getItem(claim(base,storage)),write:(base:string,value:string,storage:Store)=>storage.setItem(claim(base,storage),value),clear:(base:string,storage:Store)=>storage.removeItem(claim(base,storage))};
}
export const draftSlots=createDraftSlots(typeof sessionStorage==='undefined'?undefined:sessionStorage);
