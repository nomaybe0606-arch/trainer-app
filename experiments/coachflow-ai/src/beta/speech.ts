/** Validation view only. Original speech and model values are never rewritten. */
const values:Record<string,number>={ноль:0,один:1,одна:1,одно:1,два:2,две:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9,десять:10,одиннадцать:11,двенадцать:12,тринадцать:13,четырнадцать:14,пятнадцать:15,шестнадцать:16,семнадцать:17,восемнадцать:18,девятнадцать:19,двадцать:20,тридцать:30,сорок:40,пятьдесят:50,шестьдесят:60,семьдесят:70,восемьдесят:80,девяносто:90,сто:100,двести:200,триста:300,четыреста:400,пятьсот:500,шестьсот:600,семьсот:700,восемьсот:800,девятьсот:900};
const list=(low:number,high:number)=>Object.keys(values).filter(w=>values[w]>=low&&values[w]<=high).sort((a,b)=>b.length-a.length).join('|');
const unit=`(?:${list(0,19)})`,ones=`(?:${list(1,9)})`,tens=`(?:${list(20,90)})(?:\\s+${ones})?`,small=`(?:${tens}|${unit})`,hundreds=`(?:${list(100,900)})(?:\\s+${small})?`;
export function speechNumbers(text:string){return text.toLocaleLowerCase().replace(/ё/g,'е').replace(new RegExp(`(?<!\\p{L})(?:${hundreds}|${small})(?!\\p{L})`,'gu'),m=>String(m.split(/\s+/).reduce((n,w)=>n+values[w],0)));}
export const kgUnits='(?:кг|kg|килограмм(?:а|ов)?)';
