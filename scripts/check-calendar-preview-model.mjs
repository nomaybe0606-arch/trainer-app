import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const out=resolve('output/calendar-preview-20261119/model');mkdirSync(out,{recursive:true});
const bundle=await build({stdin:{contents:"export * from './src/lib/calendarDayPreview';export * from './src/lib/holdPreviewPosition';",resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'node'});
writeFileSync(resolve(out,'model.mjs'),bundle.outputFiles[0].text);const m=await import(pathToFileURL(resolve(out,'model.mjs')));
const checks=[],check=(ok,label)=>{assert(ok,label);checks.push(label);};
const rows=[{id:'null',scheduled_date:'2026-11-19',scheduled_time:null},{id:'late',scheduled_date:'2026-11-19',scheduled_time:'23:59:00'},{id:'midnight',scheduled_date:'2026-11-19',scheduled_time:'00:00:00'},{id:'previous',scheduled_date:'2026-11-18',scheduled_time:'23:59:00'}];
check(m.calendarWorkoutsForDate(rows,'2026-11-19').map(x=>x.id).join()==='midnight,late,null','Date membership uses the literal local date, times sort with null last, no deduplication');
check(rows[0].id==='null'&&m.calendarWorkoutsForDate(rows,'2026-11-20').length===0,'Filtering does not mutate shared cache or borrow the adjacent UTC day');
check(m.calendarWorkoutTime(null)===null&&m.calendarWorkoutTime('00:00:00')==='00:00','Absent time differs from genuine scheduled midnight');
check(m.calendarWorkoutStatus('draft','ru')==='Черновик'&&m.calendarWorkoutStatus('completed','en')==='Completed'&&m.calendarWorkoutStatus('unknown','ru')===undefined,'Only existing supported statuses are labelled');
for(const width of [304,374,828,1424])for(const height of [140,260,720])for(const edge of ['tl','tr','bl','br']){
 const bounds={left:8,right:8+width,top:47,bottom:47+height},anchor={left:edge.endsWith('l')?8:width-32,right:edge.endsWith('l')?48:width+8,top:edge.startsWith('t')?47:height+7,bottom:edge.startsWith('t')?87:height+47};
 const result=m.holdPreviewPosition(anchor,bounds,320,480);
 check(result.left>=bounds.left&&result.left+result.width<=bounds.right&&result.top>=bounds.top&&result.top+Math.min(480,result.maxHeight)<=bounds.bottom,'Safe rectangle contains compact preview '+[width,height,edge].join('/'));
}
writeFileSync(resolve(out,'results.json'),JSON.stringify({checks,hostedConnections:false},null,2));console.log('Calendar preview model checks PASS:',checks.length);
