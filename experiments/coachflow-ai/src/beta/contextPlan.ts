import type {CoachMessage,ProviderRequest,ProviderContext} from '../contracts.ts';
import type {CommandScope,LunaCommand} from '../mvp/luna/command.ts';
import {mentionedClientIds,clientReferences} from './scope.ts';
import {ambiguousClientMentions,resolveClientMentions} from './clientNames.ts';
import {mentionedDates,offsetDay} from './dates.ts';

/** A narrow, deterministic envelope only. Luna still makes every professional decision. */
export function directProgramCommand(scope:CommandScope,latestMessage:string):LunaCommand|undefined{
 const text=scope.message;
 if(!/(?:создай|создать|составь|подготовь|предложи|сделай|набросай).{0,90}(?:тренировку|программу)/iu.test(text))return;
 // Compound actions, edits, negation, recurring plans and ambiguous dates retain the general interpreter.
 if(/клиент[а-яё]*\s+(?:созда|добав)|(?:созда[йть]+|заведи|добавь).{0,30}клиент|замени|измени|добавь|перенеси|заверши|запиши|записать|запомни|обнови|удали|отмени|скорректируй|выполнил|выполненн|фактич|мы\s+сделали|по\s+факту|кажд|недел|месяц|(?:не|нельзя)\s+(?:созда|состав|подготов|сдела)|если.{0,50}(?:созда|состав)|иначе|если|после подтвержд|только после|^\s*не\s|ещ[её]\s+одну|вторую|дважды/iu.test(text))return;
 if(ambiguousClientMentions(resolveClientMentions(scope.clients,text,scope.aliases)).length)return;
 const references=resolveClientMentions(scope.clients,text,scope.aliases),named=mentionedClientIds(scope);
 // Never let a recognized client hide another unknown addressee, or guess from a stale fallback.
 for(const m of text.matchAll(/(?:для|клиент[ауеом]*)\s+([\p{L}-]+)(?:\s+и\s+([\p{L}-]+))?/giu))for(const word of [m[1],m[2]].filter(Boolean))if(!/^(?:него|не[её]|них|меня|клиента|всех|каждого)$/iu.test(word)&&!references.some(r=>r.quote.toLowerCase().split(/\s+/).includes(word.toLowerCase())))return;
 for(const m of text.matchAll(/(?<!\p{L})[А-ЯЁ][а-яё-]+/gu))if(!references.some(r=>m.index!>=r.start&&m.index!<r.start+r.quote.length)&&!/^(?:Создай|Создать|Составь|Подготовь|Предложи|Сделай|Набросай|Уточнение|Попробуй|Повтори|Да|Подтверждаю|Сохрани|На|В)$/u.test(m[0]))return;
 if(!named.length&&!/^(?:создай|создать|составь|подготовь|предложи|сделай|набросай)\s+(?:(?:одну|новую|следующую)\s+)?(?:тренировку|программу)(?:\s+(?:для него|для не[её]|этому клиенту))?(?:\s+на\s+(?:сегодня|завтра|послезавтра|пятницу|субботу|воскресенье|понедельник|вторник|среду|четверг|20\d{2}-\d{2}-\d{2}))?[.!?\s]*$/iu.test(text))return;
 const ids=named.length?named:[scope.context?.clientId??scope.fallbackClientId].filter((v):v is string=>!!v);
 if(!ids.length||ids.some(id=>!scope.clients.some(c=>c.id===id)))return;
 const latestDates=latestMessage.length<80?mentionedDates(latestMessage,scope.currentLocalDay):[],dates=latestDates.length===1?latestDates:mentionedDates(text,scope.currentLocalDay);
 if(dates.length>1)return;
 if(!dates.length&&/понедельник|вторник|сред[ау]|четверг|пятниц|суббот|воскресень|январ|феврал|марта|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр|на\s+\d/iu.test(text))return;
 const date=dates[0]??scope.context?.date??scope.fallbackDate??scope.currentLocalDay;
 if(date<scope.currentLocalDay||ids.some(id=>scope.drafts.some(d=>d.clientId===id&&d.date===date)))return;
 const times=[...text.matchAll(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g)].map(m=>m[1].padStart(2,'0')+':'+m[2]);
 if(new Set(times).size>1||/в\s+\d{1,2}(?:\s*час|\s*ч\b|[.])/iu.test(text))return;
 const preview=/предложи|черновик|не\s+(?:[\p{L}-]+\s+){0,3}сохран|без\s+(?:сохранения|записи)|только\s+(?:предлож|посмотр)|сначала\s+(?:покажи|посмотр)|подготовь|\bdraft\b|\bpreview\b/iu.test(text),mode=preview?'draft':'create';
 return{version:'luna-mvp-command/v2',kind:'training',mode,client:null,question:null,unsupported:[],findIds:[],targets:ids.map(clientId=>{
  const ref=clientReferences(scope).find(r=>r.clientId===clientId);return{clientId,resolution:ref?'message':'context',clientQuote:ref?.quote??null,date:dates.length?date:null,dateQuote:dates.length?text:null,time:times[0]??null,timeQuote:times.length?text:null,workoutId:null,instruction:'Выполни полный запрос тренера по проверенному контексту; профессиональные решения сформируй самостоятельно.'};
 })};
}

export function newClientOnly(text:string){return /(?:создай|создать|заведи|добавь|подготовь|покажи)\s+(?:(?:нового|новую|карточку)\s+)?клиент/iu.test(text)&&!/трениров|упражнен|подход|расписани|запиши|заверши|перенеси|обнови|замер|проанализ|объясни|почему|подбери|посовет|профессион|истори/iu.test(text);}
export function calendarOnly(text:string){return /расписани|календар|перенеси|перенести|отмени\s+занят|запиши.{0,60}(?:на|в)\s|свободн.{0,20}(?:время|окно|слот)/iu.test(text)&&!/подход|вес|повтор|программ|составь|создай|сделали|заверши|замер|методолог|почему|объясни|влия|восстанов|анализ/iu.test(text);}
export function calendarWorkouts(scope:CommandScope){
 const dates=mentionedDates(scope.message,scope.currentLocalDay).sort();
 if(!dates.length&&/(?:следующ|текущ|эту).{0,8}недел/iu.test(scope.message)){
  const weekday=(new Date(scope.currentLocalDay+'T12:00:00Z').getUTCDay()+6)%7,from=offsetDay(scope.currentLocalDay,/следующ/iu.test(scope.message)?7-weekday:-weekday),to=offsetDay(from,6);return scope.workouts.filter(w=>w.date!==null&&w.date>=from&&w.date<=to);
 }
 if(/весь|все\s+(?:занятия|тренировки)|месяц|год|недел|период|с\s+\d/iu.test(scope.message)&&!dates.length)return scope.workouts;
 const from=dates[0]??scope.context?.date??scope.currentLocalDay,to=dates.at(-1)??from;
 // Include all clients' busy slots in the requested period; no unrelated profile data is needed.
 return scope.workouts.filter(w=>w.date!==null&&w.date>=from&&w.date<=to);
}
/** Remove exact duplicates and serialized programmes already present in checked targets. Never summarize coach speech. */
export function scopedDialogue(dialogue:readonly CoachMessage[],message:string,targets:ProviderRequest['targets']=[]):CoachMessage[]{
 return dialogue.flatMap(entry=>{
  if(entry.role==='user'&&message.includes(entry.text))return[];
  if(entry.role==='assistant'){try{const parsed=JSON.parse(entry.text);if(Array.isArray(parsed)&&parsed.every(d=>d&&typeof d.id==='string'&&Array.isArray(d.exercises))){
   const relevant=parsed.filter(d=>targets.some(t=>t.clientId===d.clientId&&t.current?.id!==d.id));if(!relevant.length)return[];
   return[{...entry,text:'Предыдущие черновики, НЕ выполненные результаты: '+JSON.stringify(relevant.map(d=>({id:d.id,clientId:d.clientId,date:d.date,exercises:d.exercises.map((e:any)=>({exerciseId:e.exerciseId,sets:e.sets,restSeconds:e.restSeconds,targetRir:e.targetRir})),explanation:d.modelExplanation})))}];
  }}catch{/* Ordinary assistant text remains unchanged. */}}
  return[structuredClone(entry)];
 });
}
/** Unknown/new preferences remain intact; only text already present verbatim is omitted. */
export function preferenceView<T extends {preferences:Array<{clientId:string;values:unknown}>}>(preferences:T,context:ProviderContext):T{
 return{...preferences,preferences:preferences.preferences.map(p=>{if(!p.values||typeof p.values!=='object'||Array.isArray(p.values))return p;const notes=context.clients.find(c=>c.id===p.clientId)?.notes??'';return{...p,values:Object.fromEntries(Object.entries(p.values).filter(([,v])=>typeof v!=='string'||!v||!notes.includes(v)))};})};
}

/** Select schemas, never permissions. The independent validator also enforces this allowlist. */
export function scopedCommandSystem(system:string,allowed:readonly string[]):string{
 const marker='\nСТАБИЛЬНЫЕ КОНТРАКТЫ ИНСТРУМЕНТОВ:\n',start=system.indexOf(marker),end=system.indexOf('\nВыход должен быть компактным:',start);if(start<0||end<0)throw Error('Missing tool contract boundary');
 const tools=JSON.parse(system.slice(start+marker.length,end));return system.slice(0,start)+marker+JSON.stringify(Object.fromEntries(allowed.map(k=>[k,tools[k]])))+'\nДля этой задачи доступны только перечисленные инструменты. Не расширяй область операции.'+system.slice(end);
}

/** Existing prescriptions are not history. Their facts are already in the separate checked evidence block. */
export function targetView(targets:ProviderRequest['targets']):unknown[]{
 return targets.map(t=>({...t,current:t.current?{id:t.current.id,clientId:t.current.clientId,date:t.current.date,revision:t.current.revision,title:t.current.title,modelExplanation:(t.current as any).modelExplanation,
  exercises:t.current.exercises.map(e=>{const v=e as unknown as Record<string,unknown>;return Object.fromEntries(['exerciseId','measurement','weightUnit','sets','restSeconds','reasonCode','evidenceIds','variationValue','targetRir','loadMode','trainingFormat','modelExplanation'].filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]]));})}:null}));
}

/** Factual logging needs possible matches for that date/current workout, not the client's complete calendar. */
export function operationalWorkouts(scope:CommandScope){
 if(!/фактич|выполненн|мы\s+сделали|запиши.*(?:подход|результат)|заверши/iu.test(scope.message))return scope.workouts;
 const dates=mentionedDates(scope.message,scope.currentLocalDay);if(!dates.length&&/последн|предыдущ|месяц|недел/iu.test(scope.message))return scope.workouts;
 const selected=new Set(dates.length?dates:[scope.context?.date??scope.currentLocalDay]);return scope.workouts.filter(w=>w.id===scope.context?.workoutId||scope.message.includes(w.id)||w.date!==null&&selected.has(w.date));
}
