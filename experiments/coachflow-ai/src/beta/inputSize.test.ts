import test from 'node:test';import assert from 'node:assert/strict';
import {commandContext}from '../mvp/luna/command.ts';import{createComplexScenario}from'../server/complexComparison.ts';
import{buildContext}from'../context.ts';
import{programContext}from'../server/compactProgram.ts';
test('real catalogue/template scale fits interpreter budget without dropping identities or historical facts',()=>{
 const data=createComplexScenario().data,context=buildContext(data,[]);
 context.catalog=Array.from({length:341},(_,i)=>({...context.catalog[0],id:'catalog-'+i,name:'Упражнение из рабочего каталога '+i}));
 context.templates=Array.from({length:41},(_,i)=>({id:'template-'+i,name:'Шаблон '+i,exerciseIds:context.catalog.slice(0,12).map(e=>e.id),entries:Array.from({length:12},(_,n)=>({exercise_id:'catalog-'+n,sets:3,reps:12,rest_seconds:120,notes:'Параметры существующего шаблона '.repeat(5)}))}));
 const before=JSON.stringify(context),projected=commandContext(context) as any;
 assert(Buffer.byteLength(before)>200000);assert(Buffer.byteLength(JSON.stringify(projected))<90000);
 assert.equal(projected.catalog.length,341);assert.equal(projected.templates.length,41);assert.deepEqual(projected.evidence,context.evidence);assert.deepEqual(projected.templates.map((t:any)=>t.exerciseIds),context.templates.map(t=>t.exerciseIds));assert.equal(JSON.stringify(context),before);
});
test('program wire view preserves facts, equipment limits and requested template details without all unrelated nested rows',()=>{
 const context=buildContext(createComplexScenario().data,['demo-client-f']);context.source='authorized';context.catalog[0].loadProfile={kind:'external',source:'verified-equipment',version:'1',limits:{unit:'kg',minimum:5,maximum:100,increment:5}};
 context.templates=[{id:'selected',name:'Приоритетный',exerciseIds:[context.catalog[0].id],entries:[{sets:3,reps:5,rest_seconds:180}],groups:[]},{id:'other',name:'Другой',exerciseIds:[context.catalog[1].id],entries:[{sets:10,reps:100}],groups:[]}];
 const before=JSON.stringify(context),r={context,targets:[],message:{source:'text',text:'Используй шаблон selected'}} as any,view=programContext(r) as any;
 assert.deepEqual(view.templates[0].entries,context.templates[0].entries);assert.equal(view.templates[1].entries,undefined);assert.deepEqual(view.catalog[0].loadProfile.limits,context.catalog[0].loadProfile.limits);const mapId=(id:string)=>view.catalog.find((e:any)=>e.name===context.catalog.find(e=>e.id===id)!.name)!.id;
 assert.deepEqual(view.evidence,context.evidence.map(e=>({...e,exerciseId:mapId(e.exerciseId)})));assert.deepEqual(view.clients,context.clients.map(c=>({...c,preferredExerciseIds:c.preferredExerciseIds.map(mapId),excludedExerciseIds:c.excludedExerciseIds.map(mapId)})));assert.equal(JSON.stringify(context),before);
});
