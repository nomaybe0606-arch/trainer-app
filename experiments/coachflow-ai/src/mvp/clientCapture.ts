import type {NewClientInput} from '../../../../src/lib/clientCreation.ts';
export interface ClientPreview extends Required<Omit<NewClientInput,'weight'|'phone'|'email'>> {weight:number|null;extras:Record<string,string>;sourceMessages:string[];phone?:string|null;email?:string|null}
export const isCreateClientIntent=(s:string)=>/(?:создай|создать|добавь|добавить|заведи|подготовь|покажи|новый|нового|новая)\s+(?:нового\s+|новую\s+)?клиент[а-я]*/iu.test(s);
const blank=():ClientPreview=>({first_name:'',last_name:'',goal:'',weight:null,limitations:'',notes:'',extras:{},sourceMessages:[]});
/** Deliberately limited offline mock extraction. No external LLM and no inferred ages/DOB/medical facts. */
export function extractClientPreview(message:string,previous?:ClientPreview):ClientPreview{
 const d=previous?structuredClone(previous):blank();d.sourceMessages.push(message);
 const name=message.match(/(?:имя\s*(?:на|:)?|зовут)\s*([а-яёa-z-]+)(?:\s+([а-яёa-z-]+))?/iu)??message.match(/клиент(?:а|ку)?(?=\s|:|$)\s*:?\s*([а-яёa-z-]+)(?:\s+([а-яёa-z-]+))?/iu);
 const sentenceName=message.match(/(?:клиент(?:а|ку)?|карточку(?: клиента)?)\s*[.:]\s*([А-ЯЁA-Z][а-яёa-z-]+)(?:\s+([А-ЯЁA-Z][а-яёa-z-]+))?/u);
 const parsedName=sentenceName??name;
 const nonNames=new Set(['с','без','имя','цель','вес','возраст','рост','опыт','лет','года','год','который','которую','по','на','для']);
 if(parsedName&&!nonNames.has(parsedName[1].toLowerCase())){d.first_name=parsedName[1];if(parsedName[2]&&!nonNames.has(parsedName[2].toLowerCase()))d.last_name=parsedName[2];}
 const last=message.match(/[Фф]амили[яю]\s*(?:на|:)?\s*([А-ЯЁA-Z][а-яёa-z-]+)/u);if(last)d.last_name=last[1];
 const weight=message.match(/(?:вес(?:ит)?\s*(?:на|:|—|=)?\s*|(?<!\d))(-?\d+(?:[.,]\d+)?)\s*(?:кг|килограмм)/iu)??message.match(/вес\s*(?:на|:|—|=)?\s*(-?\d+(?:[.,]\d+)?)/iu);
 if(weight)d.weight=Number(weight[1].replace(',','.'));
 const email=message.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/iu);if(email)d.email=email[0];
 const phone=message.match(/(?:телефон|тел\.)\s*[:=]?\s*(\+?[\d ()-]{7,22}\d)/iu);if(phone)d.phone=phone[1].trim();
 const explicitAge=message.match(/возраст\s*(?:на|:|=)?\s*(\d{1,3})(?!\d)/iu);
 const implicitAge=[...message.matchAll(/(\d{1,3})\s*(?:лет|года?|год)(?!\p{L})/giu)].find(m=>!/(?:опыт|стаж|тренир[а-яё]*|занима[а-яё]*)[^,;\n]{0,30}$/iu.test(message.slice(Math.max(0,m.index!-40),m.index)));
 const age=explicitAge??implicitAge;if(age)d.extras.age=age[1]+' лет (со слов тренера; дата рождения не известна)';
 const height=message.match(/рост\s*(?:на|:|—|=)?\s*(\d+(?:[.,]\d+)?)\s*(?:см)?/iu);if(height)d.extras.height=height[1]+' см';
 const sections=message.split(/[;\n]|,(?=\s*(?:цель|опыт|ограничени|предпочтени|заметк|вес|рост|возраст|имя|фамили))/iu);
 for(const part of sections){
  const section=part.trim().replace(/^(?:измени(?:ть)?|исправь|добавь|уточни)\s+/iu,'');
  const match=section.match(/^(цель|цели|опыт|ограничения|предпочтения|заметки)\s*(?:на|:|—|=)?\s+(.+?)\s*$/iu);
  if(!match)continue;const value=match[2].trim(),key=match[1].toLowerCase();
  if(key==='цель'||key==='цели')d.goal=value;else if(key==='ограничения')d.limitations=value;else if(key==='заметки')d.extras.other=value;else d.extras[key]=value;
 }
 const naturalGoal=message.match(/(?:хочет|планирует)\s+([^,;.!?\n]+)/iu);if(naturalGoal&&!/(?:цель|цели)\s*(?:на|:|—|=)?\s+/iu.test(message))d.goal=naturalGoal[1].trim();
 if(/^похудеть$/iu.test(d.goal))d.goal='снижение веса';
 const naturalExperience=message.match(/(?<!\p{L})(?:новичок|начинающ(?:ая|ий)|раньше не тренировался|раньше не тренировалась)(?!\p{L})/iu);if(naturalExperience&&!d.extras.опыт)d.extras.опыт=naturalExperience[0];
 const naturalLimitation=message.match(/(?<!\p{L})(?:болит|боль в|без ограничений)[^,;.!?\n]*/iu);if(naturalLimitation&&!/ограничения\s*(?:на|:|—|=)?\s+/iu.test(message))d.limitations=naturalLimitation[0];
 const reportedConditions=message.match(/(?:у него|у неё|у нее|у клиента|есть)\s+((?:плоскостопие|сколиоз)[^,;.!?\n]*)/iu);if(reportedConditions)d.limitations=reportedConditions[1].replace(/\s+и\s+/giu,', ').trim();
 const naturalPreference=message.match(/предпочитает\s+[^,;.!?\n]+/iu);if(naturalPreference&&!d.extras.предпочтения)d.extras.предпочтения=naturalPreference[0];
 // Remove only directly extracted spans. Keep the unparsed remainder verbatim in notes.
 const unmatched:string[]=[];
 for(const part of message.split(/[;\n]|,(?!\d)/u)){
  if(/^(?:измени|исправь|добавь|уточни)?\s*(?:цель|цели|опыт|ограничения|предпочтения|заметки)\s*(?:на|:|—|=)?\s+/iu.test(part.trim()))continue;
  let remaining=part;
  for(const span of [parsedName?.[0],last?.[0],weight?.[0],explicitAge?.[0],implicitAge?.[0],height?.[0],email?.[0],phone?.[0],naturalGoal?.[0],naturalExperience?.[0],naturalLimitation?.[0],reportedConditions?.[0],naturalPreference?.[0]])if(span)remaining=remaining.replace(span,'');
  remaining=remaining.replace(/^(?:создай|создать|добавь|добавить|новый|нового|новая|измени|исправь|уточни)\s*/iu,'').replace(/^[\s,:.-]+|[\s,:.-]+$/gu,'');
  if(remaining&&!/^(?:клиент[а-яё]*|убери\s+(?:вес|фамилию))$/iu.test(remaining))unmatched.push(remaining);
 }
 if(unmatched.length)d.extras.other=[d.extras.other,...unmatched].filter(Boolean).join('\n');
 if(/убери\s+(?:значение\s+)?вес/iu.test(message))d.weight=null;
 if(/убери\s+фамилию/iu.test(message))d.last_name='';
 d.notes=Object.entries(d.extras).map(([k,v])=>`${({age:'Возраст',height:'Рост',опыт:'Опыт',предпочтения:'Предпочтения',other:'Дополнительно'} as Record<string,string>)[k]??k}: ${v}`).join('\n');
 return d;
}
