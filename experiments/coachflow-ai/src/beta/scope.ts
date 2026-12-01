import type {CommandScope} from '../mvp/luna/command.ts';
import type {ToolStep} from './tools.ts';
import {mentionedDates} from './dates.ts';
const fold=(s:string)=>s.toLocaleLowerCase().replace(/ё/g,'е');
const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function nameForms(word:string){const w=fold(word),forms=[w];if(/ей$/.test(w))forms.push(...['я','ю','ем','е'].map(e=>w.slice(0,-1)+e));else if(/ий$/.test(w))forms.push(...['я','ю','ем','и'].map(e=>w.slice(0,-1)+e));else if(/[ая]$/.test(w))forms.push(...['ы','и','е','у','ю','ой','ей'].map(e=>w.slice(0,-1)+e));else if(/ь$/.test(w))forms.push(...['я','ю','ем','е','и','ью'].map(e=>w.slice(0,-1)+e));else if(/[бвгджзклмнпрстфхцчшщ]$/.test(w))forms.push(...['а','у','ом','е'].map(e=>w+e));return forms;}
const matches=(text:string,forms:string[])=>forms.some(s=>new RegExp(`(?<![\\p{L}\\p{N}])${escape(s)}(?![\\p{L}\\p{N}])`,'iu').test(fold(text)));
export function clientReferences(scope:Pick<CommandScope,'clients'|'message'>){return scope.clients.flatMap(c=>{const first=c.alias.split(/\s+/)[0],unique=scope.clients.filter(v=>fold(v.alias.split(/\s+/)[0])===fold(first)).length===1,forms=[fold(c.alias),...(unique?nameForms(first):[])];return [...scope.message.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(?:${forms.sort((a,b)=>b.length-a.length).map(escape).join('|')})(?![\\p{L}\\p{N}])`,'giu'))].map(m=>({clientId:c.id,quote:m[0],name:c.alias}));});}
export function mentionedClientIds(scope:Pick<CommandScope,'clients'|'message'>){
 const named=(text:string)=>scope.clients.filter(c=>{if(text.includes(c.id)||matches(text,[fold(c.alias)]))return true;const first=c.alias.split(/\s+/)[0];return scope.clients.filter(v=>fold(v.alias.split(/\s+/)[0])===fold(first)).length===1&&matches(text,nameForms(first));}).map(c=>c.id);
 if(/(?<!\p{L})(?:всем|всех|все)(?!\p{L})(?:\s+[\p{L}\d]+){0,3}\s+клиент/iu.test(scope.message)){
  const clause=scope.message.split(/кроме|за исключением/iu)[1],excluded=clause?named(clause):[];
  if(clause&&!excluded.length)throw Error('Уточните, кого исключить из списка клиентов.');
  return scope.clients.filter(c=>!excluded.includes(c.id)).map(c=>c.id);
 }
 return named(scope.message);
}
/** Recheck the target independently of model interpretation, before any domain write. */
export function assertWorkflowScope(steps:ToolStep[],scope:CommandScope){
 const mentioned=new Set(mentionedClientIds(scope)),contextClient=scope.context?.clientId??scope.fallbackClientId;
 const authorizedClient=(id:string)=>{if(!scope.clients.some(c=>c.id===id)||!mentioned.has(id)&&!(mentioned.size===0&&id===contextClient))throw Error('Уточните клиента: цель команды не подтверждена контекстом или именем.');};
 for(const s of steps){const a=s.args;if(s.tool==='remember_rule'&&a.clientId===null&&/(?:этому клиенту|для него|для неё|для нее|только этому)/iu.test(s.quote))throw Error('Уточните область правила: клиента нельзя заменить общей методологией тренера.');
  if(typeof a.clientId==='string'&&!a.clientId.startsWith('$'))authorizedClient(a.clientId);
  if(a.draftId&&!a.draftId.startsWith('$')){const draft=scope.drafts.find(d=>d.id===a.draftId);if(!draft)throw Error('Draft outside authorized conversation');authorizedClient(draft.clientId);}
  if(a.workoutId&&!a.workoutId.startsWith('$')){
   const w=scope.workouts.find(w=>w.id===a.workoutId);if(!w)throw Error('Workout outside authorized context');
   if(a.workoutId===scope.context?.workoutId&&!mentioned.size)continue;
   authorizedClient(w.clientId);const dates=mentionedDates(s.quote,scope.currentLocalDay),candidates=scope.workouts.filter(row=>row.clientId===w.clientId&&(!dates.length||row.date!==null&&dates.includes(row.date)));
   if(a.workoutId===scope.context?.workoutId||a.workoutId===scope.fallbackWorkoutId)continue;
   const times=[...s.quote.matchAll(/([01]?\d|2[0-3]):([0-5]\d)/g)].map(m=>m[1].padStart(2,'0')+':'+m[2]);
   const selected=times.length?candidates.filter(row=>row.time&&times.includes(row.time.slice(0,5))):candidates;
   if(selected.length!==1||selected[0].id!==w.id)throw Error('Уточните тренировку: найдено несколько подходящих записей.');
  }
 }
 if(steps.some(s=>['generate_training','revise_training','schedule','record_workout'].includes(s.tool)))for(const id of mentioned)if(!steps.some(s=>s.args.clientId===id||scope.workouts.some(w=>w.id===s.args.workoutId&&w.clientId===id)||scope.drafts.some(d=>d.id===s.args.draftId&&d.clientId===id)))throw Error('Explicitly requested client omitted');
}
