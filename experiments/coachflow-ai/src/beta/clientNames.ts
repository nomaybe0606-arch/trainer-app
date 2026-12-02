import type {DemoClient} from '../contracts.ts';

export interface ConfirmedClientAlias {clientId:string;alias:string;confirmedAt:string;source:'coach-confirmation'}
export interface ClientMention {clientId:string;quote:string;name:string;start:number;score:number;kind:'name'|'nickname'|'confirmed'|'typo'}
const fold=(s:string)=>s.toLocaleLowerCase('ru').replace(/ё/g,'е');
// Name families are language data, never a global association with a trainer's client ID.
// Shared forms (Саша, Женя, Валя...) deliberately produce multiple candidates.
const families=[
 'софия софья софа соня','александр саша шура','александра саша шура',
 'алексей лёша алёша','дмитрий дима митя','екатерина катя катюша',
 'наталья наталия наташа','анастасия настя','мария маша','елена лена',
 'татьяна таня','ольга оля','ирина ира','анна аня анюта','дарья даша',
 'елизавета лиза','виктория вика','евгений женя','евгения женя',
 'валентин валя','валентина валя','владислав влад слава','владимир вова володя',
 'станислав стас слава','вячеслав слава','михаил миша','николай коля',
 'павел паша павла павлу павлом павле','сергей серёжа','андрей андрюша',
 'никита никитка','артём тема','артемий тема','константин костя','денис ден',
 'иван ваня','пётр петя','роман рома','максим макс','валерий валера',
 'алёна елена лена','любовь люба','людмила люда','полина поля','вероника ника',
].map(s=>s.split(' ').map(fold));

export function clientNameForms(word:string):string[]{
 const w=fold(word),forms=[w];
 if(/(?:ей|ий)$/.test(w))forms.push(...['я','ю','ем','е','и'].map(e=>w.slice(0,-1)+e));
 else if(/ия$/.test(w))forms.push(...['и','ю','ей','е'].map(e=>w.slice(0,-1)+e));
 else if(/[ая]$/.test(w))forms.push(...['ы','и','е','у','ю','ой','ей'].map(e=>w.slice(0,-1)+e));
 else if(/ь$/.test(w))forms.push(...['я','ю','ем','е','и','ью'].map(e=>w.slice(0,-1)+e));
 else if(/[бвгджзклмнпрстфхцчшщ]$/.test(w))forms.push(...['а','у','ом','е'].map(e=>w+e));
 return [...new Set(forms)];
}
function oneEdit(a:string,b:string){
 if(a===b||Math.abs(a.length-b.length)>1)return false;
 if(a.length===b.length){const diff=[...a].flatMap((c,i)=>c!==b[i]?[i]:[]);return diff.length===1||diff.length===2&&diff[1]===diff[0]+1&&a[diff[0]]===b[diff[1]]&&a[diff[1]]===b[diff[0]];}
 const [short,long]=a.length<b.length?[a,b]:[b,a];let i=0;while(i<short.length&&short[i]===long[i])i++;return short.slice(i)===long.slice(i+1);
}
export function resolveClientMentions(clients:readonly DemoClient[],message:string,aliases:readonly ConfirmedClientAlias[]=[]):ClientMention[]{
 const text=fold(message),result:ClientMention[]=[];
 for(const c of clients){
  const first=fold(c.alias.split(/\s+/)[0]),family=families.filter(f=>f.includes(first)).flat(),confirmed=aliases.filter(a=>a.clientId===c.id&&a.source==='coach-confirmation').flatMap(a=>clientNameForms(a.alias));
  const candidates=[{form:fold(c.alias),score:120,kind:'name' as const},...clientNameForms(first).map(form=>({form,score:100,kind:'name' as const})),...family.flatMap(clientNameForms).map(form=>({form,score:90,kind:'nickname' as const})),...confirmed.map(form=>({form,score:110,kind:'confirmed' as const}))];
  const surname=c.alias.trim().split(/\s+/).slice(1).join(' ');if(surname)for(const firstForm of [...clientNameForms(first),...family.flatMap(clientNameForms)])for(const lastForm of clientNameForms(surname))candidates.push({form:firstForm+' '+lastForm,score:140,kind:'name'});
  const unique=new Map<string,(typeof candidates)[number]>();for(const candidate of candidates)if(!unique.has(candidate.form)||unique.get(candidate.form)!.score<candidate.score)unique.set(candidate.form,candidate);
  for(const candidate of unique.values()){let from=0,index:number;while((index=text.indexOf(candidate.form,from))>=0){from=index+Math.max(1,candidate.form.length);if(/[\p{L}\p{N}]/u.test(text[index-1]??'')||/[\p{L}\p{N}]/u.test(text[from]??''))continue;result.push({clientId:c.id,quote:message.slice(index,from),name:c.alias,start:index,score:candidate.score,kind:candidate.kind});}}

  // Fuzzy matching is restricted to an apparent addressee or a short clarification, never every word of a medical question.
  const query=[...text.matchAll(/(?:для|клиент[ауеом]*)\s+([а-я]{4,})/gu)].map(m=>({word:m[1],start:m.index!+m[0].length-m[1].length}));
  if(/^[а-я -]{4,60}$/u.test(text.trim())&&text.trim().split(/\s+/).length<=3){const word=text.trim().split(/\s+/)[0];query.push({word,start:text.indexOf(word)});}
  for(const q of query)if(!result.some(r=>r.clientId===c.id&&r.start===q.start)&&candidates.some(v=>v.form.length>=4&&oneEdit(q.word,v.form)))result.push({clientId:c.id,quote:message.slice(q.start,q.start+q.word.length),name:c.alias,start:q.start,score:70,kind:'typo'});
 }
 const best=result.filter(r=>!result.some(v=>v.score>r.score&&v.start<=r.start&&v.start+v.quote.length>=r.start+r.quote.length));
 return best.filter((r,i)=>best.findIndex(v=>v.clientId===r.clientId&&v.start===r.start&&v.quote===r.quote)===i);
}
export function ambiguousClientMentions(refs:readonly ClientMention[]){return refs.filter(r=>refs.some(v=>v.start===r.start&&v.quote===r.quote&&v.clientId!==r.clientId));}
