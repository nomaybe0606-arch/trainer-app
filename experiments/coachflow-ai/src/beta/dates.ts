import {validDate} from '../context.ts';
const weekdays=['понедельник','вторник','сред','четверг','пятниц','суббот','воскресень'];
/** Local civil dates only: no UTC/local timezone conversion when adding days. */
export function offsetDay(day:string,offset:number){if(!validDate(day))throw Error('Invalid local day');const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
export function mentionedDates(text:string,today:string){
 const dates=new Set<string>();for(const m of text.matchAll(/\b20\d{2}-\d{2}-\d{2}\b/g))if(validDate(m[0]))dates.add(m[0]);
 for(const m of text.matchAll(/\b(\d{1,2})\.(\d{1,2})(?:\.(20\d{2}))?\b/g)){const value=`${m[3]??today.slice(0,4)}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;if(validDate(value))dates.add(value);}
 for(const [word,n]of [['сегодня',0],['завтра',1],['послезавтра',2],['вчера',-1],['позавчера',-2]] as const)if(new RegExp(`(?<!\\p{L})${word}(?!\\p{L})`,'iu').test(text))dates.add(offsetDay(today,n));
 const current=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7;
 weekdays.forEach((word,index)=>{if(!new RegExp(word,'iu').test(text))return;let offset=(index-current+7)%7;if(/следующ.*недел/iu.test(text))offset=7-current+index;else if(/прошл.*недел/iu.test(text))offset=-7-current+index;dates.add(offsetDay(today,offset));});
 return [...dates];
}
export function assertToolDate(value:unknown,quote:string,today:string,fallback?:string){
 if(typeof value!=='string'||!validDate(value))throw Error('Уточните календарную дату.');const dates=mentionedDates(quote,today);
 if(dates.length? !dates.includes(value):value!==(fallback??today))throw Error('Уточните дату: назначение не совпадает с формулировкой команды.');
}
export function programDateAllowed(value:string,quote:string,today:string){
 if(!validDate(value)||!/недел/iu.test(quote))return false;
 const next=/следующ/iu.test(quote),weekday=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7,start=next?offsetDay(today,7-weekday):today;
 const raw=quote.match(/(?:на|программ[ауы]?\s+на)\s+(\d+|две|три|четыре)\s+недел/iu)?.[1],weeks=raw?({две:2,три:3,четыре:4} as Record<string,number>)[raw]??Number(raw):1;
 return Number.isInteger(weeks)&&weeks>=1&&weeks<=12&&value>=start&&value<=offsetDay(start,weeks*7-1);
}
