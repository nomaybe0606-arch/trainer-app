import type {DemoClient} from '../contracts.ts';
import {validDate} from '../context.ts';
import {toLocalDateValue} from '../../../../src/lib/localCalendarDate.ts';
export type WorkScreen='ai'|'dashboard'|'builder'|'active'|'client'|'calendar'|'clients';
export interface ScreenContext {screen:WorkScreen;clientId?:string;workoutId?:string;date?:string;time?:string;timezone?:string;editorDirty?:boolean}
/** Future input boundary. An observation must come from explicit coach data, never from planned sets. */
export interface ActualSetObservation {workoutId:string;exerciseInstanceId:string;weightKg:number|null;reps:number|null;seconds:number|null;source:'coach_explicit';completed:true}
export type FutureVoiceAction='record_actual_sets'|'revise_remaining'|'finish_workout'|'describe_completed_workout';
export interface PlannedTarget {clientId:string;date:string;time:string|null;message:string;workoutId?:string}
export interface InteractionPlan {kind:'client'|'training'|'clarify'|'unsupported'|'find'|'workflow'|'conversation';save:boolean;targets:PlannedTarget[];message?:string;unsupported:string[];findIds?:string[];steps?:import('../beta/tools.ts').ToolStep[]}
const normalize=(s:string)=>s.trim().toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/\s+/g,' ');
export function clientCreationMode(text:string):'create'|'preview'|null{
 if(/(?:подготовь|покажи|предложи|черновик|набросай)\s+(?:(?:черновик|предварительную)\s+)?(?:карточк[ау]|клиента)(?!\p{L})/iu.test(text))return'preview';
 return/(?:создай|создать|добавь|добавить|заведи|новый|нового|новая)\s+(?:нового\s+|новую\s+)?клиент[а-яё]*/iu.test(text)?'create':null;
}
export function planInteraction(text:string,clients:DemoClient[],fallback:{clientId?:string;date?:string;workoutId?:string},context?:ScreenContext):InteractionPlan{
 const mode=clientCreationMode(text);if(mode)return{kind:'client',save:mode==='create',targets:[],unsupported:[]};
 const unsupported:string[]=[];
 if(/перенес|перенеси|перенос/iu.test(text))unsupported.push('Перенос существующего занятия пока не подключён. Дата не изменена.');
 if(/заверши|завершить/iu.test(text))unsupported.push('Завершение тренировки пока не подключено. Статус не изменён.');
 if(/выполнил|выполнено|по факту|запиши[^.!?]*(?:подход|результат)|внеси[^.!?]*(?:подход|результат)/iu.test(text))unsupported.push('Внесение фактически выполненных подходов пока не подключено. Плановые значения не записаны как факт.');
 if(/замени|добавь[^.!?]*упраж|перестав|измени[^.!?]*порядок/iu.test(text))unsupported.push('Добавление, замена и перестановка упражнений через чат пока не подключены.');
 if(/обнови[^.!?]*(?:данные|сведения|карточк)/iu.test(text))unsupported.push('Изменение существующей карточки клиента через чат пока не подключено.');
 const create=/создай|создать|добавь[^.!?]*трениров|запиши[^.!?]*и\s*(?:создай|составь)/iu.test(text),draft=/предложи|черновик|подготовь|не сохраняй|только программ/iu.test(text);
 const ids:string[]=[],unknown:string[]=[],ambiguous:string[]=[];let explicit=false;
 for(const m of text.matchAll(/demo-client-[a-z]+/giu)){explicit=true;if(clients.some(c=>c.id===m[0]))ids.push(m[0]);else unknown.push(m[0]);}
 for(const m of text.matchAll(/клиент(?:ам|ов|у|а|ы)?\s*№?\s*(\d+(?:\s*(?:,|и)\s*№?\s*\d+)*)/giu)){
  explicit=true;for(const number of m[1].match(/\d+/g)??[]){const client=clients.find(c=>c.id===`demo-client-${String.fromCharCode(96+Number(number))}`);if(client)ids.push(client.id);else unknown.push('клиент '+number);}
 }
 if(/всем\s+клиент/iu.test(text)){explicit=true;ids.push(...clients.map(c=>c.id));}
 for(const c of clients){const alias=normalize(c.alias);if(normalize(text).includes(alias)){explicit=true;ids.push(c.id);}}
 const names=new Map<string,string[]>();for(const c of clients.filter(c=>c.id.startsWith('demo-client-new'))){const n=normalize(c.alias.split(' ')[0]);names.set(n,[...(names.get(n)??[]),c.id]);}
 for(const [name,matches]of names)if(new RegExp(`(?<![\\p{L}\\p{N}])${name}(?![\\p{L}\\p{N}])`,'iu').test(normalize(text))){explicit=true;if(matches.length===1)ids.push(matches[0]);else if(!ids.some(id=>matches.includes(id)))ambiguous.push(name);}
 const unique=[...new Set(ids)];
 if(unknown.length||ambiguous.length)return{kind:'clarify',save:false,targets:[],unsupported,message:`Уточните клиентов: ${[...unknown,...ambiguous.map(n=>n+' — найдено несколько карточек')].join(', ')}. Никому не создана тренировка.`};
 if(/найди|найти|покажи\s+клиента/iu.test(text))return{kind:'find',save:false,targets:[],findIds:unique,unsupported,message:unique.length?'Найдены карточки клиентов.':'Укажите имя или номер клиента для поиска.'};
 if(!explicit){const id=context?.clientId??fallback.clientId;if(id)unique.push(id);}
 if(!create&&unsupported.length)return{kind:'unsupported',save:false,targets:[],unsupported};
 if(!unique.length)return{kind:'clarify',save:false,targets:[],unsupported,message:'Для кого подготовить тренировку? Назовите клиента или выберите его в текущем разделе.'};
 if(unique.length>10)return{kind:'clarify',save:false,targets:[],unsupported,message:'В локальном MVP один запрос поддерживает до 10 клиентов. Уточните список; запрос не выполнен.'};
 let date=context?.date??fallback.date??toLocalDateValue(new Date());
 const iso=text.match(/\b(\d{4}-\d{2}-\d{2})\b/);const dayMonth=text.match(/(?<!\d)(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?(?!\d)/);
 if(!iso&&!dayMonth&&/понедельник|вторник|сред[ау]|четверг|пятниц|суббот|воскресень|январ|феврал|марта|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр/iu.test(text))return{kind:'clarify',save:false,targets:[],unsupported,message:'Уточните календарную дату в формате ДД.ММ.ГГГГ. Текстовые названия дат mock пока не разбирает.'};
 if(iso)date=iso[1];else if(dayMonth)date=`${dayMonth[3]??date.slice(0,4)}-${dayMonth[2].padStart(2,'0')}-${dayMonth[1].padStart(2,'0')}`;
 else if(/сегодня|завтра/iu.test(text)){const d=new Date();if(/завтра/iu.test(text))d.setDate(d.getDate()+1);date=toLocalDateValue(d);}
 if(!validDate(date)||date<'2026-11-30')return{kind:'clarify',save:false,targets:[],unsupported,message:'Уточните дату в формате ДД.ММ.ГГГГ. Для этого синтетического снимка доступны даты с 30.11.2026.'};
 const timeMatch=text.match(/(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/),time=timeMatch?`${timeMatch[1].padStart(2,'0')}:${timeMatch[2]}`:context?.time??null;
 if((/(?<!\d)\d{1,2}:\d{2}(?!\d)/u.test(text)&&!timeMatch)||(time!==null&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))return{kind:'clarify',save:false,targets:[],unsupported,message:'Уточните время в формате ЧЧ:ММ. Запись не создана.'};
 if(/запиши|записать/iu.test(text)&&!create&&!draft)return{kind:'unsupported',save:false,targets:[],unsupported:['Отдельная запись без программы пока не подключена. Можно попросить «Создай тренировку клиенту … на дату и время».']};
 const targets=unique.map((clientId,index)=>{
  const number=clients.find(c=>c.id===clientId)?.id.replace('demo-client-','');const ordinal=number?.length===1?number.charCodeAt(0)-96:0;
  const reg=new RegExp(`(?:клиент(?:у|а)?\\s*№?\\s*${ordinal}(?!\\d)|${index===0?'первому':'второму'})([^;]*?)(?=клиент(?:у|а)?\\s*№?\\s*\\d|$)`,'iu');
  const clause=text.match(reg)?.[1]??text;const priority=clause.match(/груд[ьиь]|ног[иа]?|ягодиц|спин[ау]/iu)?.[0];
  const safeText=text.replace(/\s+и\s+(?:заверши|перенеси|запиши[^.!?]*(?:подход|результат)|внеси[^.!?]*(?:подход|результат))[^]*$/iu,'');
  const modelText=create?`Создай тренировку для текущего клиента. ${safeText}`:safeText;
  return{clientId,date,time,message:priority?`${modelText}\nДля текущего клиента приоритет: ${priority}.`:modelText,...(!create&&context?.workoutId&&context.clientId===clientId?{workoutId:context.workoutId}:!create&&!explicit&&fallback.workoutId?{workoutId:fallback.workoutId}:{})};
 });
 return{kind:'training',save:create&&!draft,targets,unsupported};
}
