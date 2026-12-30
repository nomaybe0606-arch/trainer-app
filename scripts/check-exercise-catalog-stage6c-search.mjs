import fs from 'node:fs'; import assert from 'node:assert/strict'; import {searchExerciseCatalog} from '../src/lib/exerciseSearch.ts';
const catalog=JSON.parse(fs.readFileSync('scripts/fixtures/exercise-catalog-stage6c.json','utf8'));
const search=q=>searchExerciseCatalog(catalog,q).map(r=>r.exercise);
assert.equal(search('').length,360); assert.equal(new Set(catalog.map(e=>e.id)).size,364);
const checks=[
 ['Румынка',/Румынская тяга/,6],['RDL',/Румынская тяга/,6],['RDL штанга',/со штангой/,1],['Румынка гантели',/гантел/,2],
 ['Болгарка',/Болгарские/,4],['Болгарские',/Болгарские/,4],['Хип траст',/Хип-траст/],['Hip thrust',/Хип-траст/],['Ягодичный мост',/Ягодичный мост|Хип-траст/],['Мостик',/Ягодичный мост|Хип-траст/],['Гакк',/Гакк/i],['Смит',/Смите/],['Гоблет',/Кубковые/,2],['Свинги',/Махи гирей/,1],['Махи гирей',/Махи гирей/,1],['Французский',/Французский/],['Скотт',/Скотта/],['Бабочка',/Сведение рук.*Бабочка/],['Обратная бабочка',/Обратная бабочка/,1],['Кроссовер',/кроссовере/],['Тяга горизонтальная',/Горизонтальная тяга/],['Тяга вертикальная',/Вертикальная тяга/],['Разгибание на трицепс',/Разгибание/],['Канат',/канат/i],['Жим узким',/узким/],['Подтягивания с весом',/дополнительным весом/,1],['Сгибание ног лёжа',/Сгибание ног лёжа в тренажёре/],['руминская тяга',/Румынская тяга/],['гиперекстензия',/Гиперэкстензия/],['жим неизвестное',null,0],['абракадабра',null,0]];
for(const [q,top,count] of checks){const result=search(q);if(top)assert.match(result[0]?.name??'',top,q);if(count!==undefined)assert.equal(result.length,count,q);}
assert.deepEqual(search('  RDL ШТАНГА  ').map(x=>x.id),search('штанга rdl').map(x=>x.id));
assert.deepEqual(search('сгибание ног лежа').map(x=>x.id),search('Сгибание ног лёжа').map(x=>x.id));
const expanded=Array.from({length:1000},(_,i)=>({...catalog[i%catalog.length],id:String(i)}));
searchExerciseCatalog(expanded,'RDL');const start=performance.now();for(const q of checks.map(r=>r[0]))searchExerciseCatalog(expanded,q);console.log('PASS',checks.length,'queries; index warm, 1000 rows mean ms',((performance.now()-start)/checks.length).toFixed(1));
