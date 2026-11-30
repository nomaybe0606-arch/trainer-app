import { createHash } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildContext, validateFixture } from '../context.ts';
import { exerciseId } from '../fixtures.ts';
import type { DemoClient, HistoryWorkout, ProviderRequest } from '../contracts.ts';
import { LayeredContextBuilder, EmptyContextSource } from './context.ts';
import type { ContextSource } from './context.ts';
import { createExplainedFixtures, EXPLAINED_SCHEMA, EXPLAINED_SYSTEM, EXPLAINED_SYSTEM_REVISION } from './programV3.ts';
import { structuredChatRequest } from '../timeweb/adapter.ts';

export const COMPLEX_OUTPUT = fileURLToPath(new URL('../../../../output/coachflow-ai-json-diagnostics/complex-comparison/', import.meta.url));
export function createComplexScenario() {
  const data = createExplainedFixtures();data.asOf = '2026-11-30';
  const client: DemoClient = {id: 'demo-client-f', alias: 'Вымышленный клиент со сложной динамикой', goal: 'hypertrophy', experience: '4 года', preferredUnit: 'kg',
    preferredExerciseIds: [1, 18, 100, 129].map(exerciseId), availableEquipment: ['Тренажёр', 'Блок', 'Без оборудования'], excludedExerciseIds: [],
    notes: 'Полностью синтетический клиент. Приоритет — грудь. Застой/спад только в жиме; в остальных упражнениях есть прогресс. Данных об общей усталости, сне и текущей готовности нет. Не диагностировать причину застоя.'};
  data.clients.push(client);
  const dates = ['2026-11-12', '2026-11-15', '2026-11-18', '2026-11-21', '2026-11-24', '2026-11-27'];
  const pressReps = [[10,9,8],[10,9,8],[10,9,8],[9,8,7],[9,8,7],[9,8,7]];
  const history: HistoryWorkout[] = dates.map((date, i) => ({id: `${client.id}/complex-${i+1}`, clientId: client.id, date,
    sets: [1,18,100,129].flatMap(seed => Array.from({length:3}, (_, j) => ({
      id: `${client.id}/complex-${i+1}/${seed}/set-${j+1}`, exerciseId: exerciseId(seed), measurement: seed===129?'time' as const:'reps' as const,
      weightKg: seed===1?60:seed===18?[35,37.5,40,40,42.5,45][i]:seed===100?70+i*2.5:null,
      reps: seed===129?null:seed===1?pressReps[i][j]:seed===18?10:12,
      seconds: seed===129?[25,28,30,32,35,38][i]:null, rpe:null, rir:seed===1&&i>=4?1:null,
      variationValue: seed===18||seed===100?'medium' as const:null, completed:true,
    }))),
  }));
  data.history.push(...history);data.templates=[];validateFixture(data);
  return {data,client,history};
}
export const COMPLEX_MESSAGE = 'Составь следующую тренировку с приоритетом груди в пределах 40 минут целиком, включая 6 минут разминки и переходы. В жиме застой и спад повторений, в остальных упражнениях прогресс. Учти подтверждённые предпочтения тренера; предложи адресное изменение для жима, не назначай общую разгрузку автоматически. Неизвестный исторический RIR остальных упражнений сам по себе не запрещает обоснованную условную прогрессию. Объясни условия изменения нагрузки, объём, RIR и отдых. Верни только JSON coachflow.ai/v3.';
export function syntheticMethodology(): ContextSource {
  const rules = [
    {id:'methodology:synthetic-chest-priority',text:'Приоритет груди реализовать в начале занятия при допустимости. Сохранять упражнение при наличии обоснованного варианта коррекции.'},
    {id:'methodology:synthetic-conditional-progress',text:'В движениях с положительной динамикой допускается условная прогрессия с проверкой запаса и техники; отсутствие записи RIR не равно запрету повышения.'},
    {id:'methodology:synthetic-time-and-supersets',text:'Суперсеты допустимы для неприоритетных упражнений. Не требовать отказа и не компенсировать локальный застой общей разгрузкой без данных.'},
  ];
  return {kind:'methodology',async load(){return{version:'synthetic-methodology/v1',source:'synthetic-owned-trainer-scenario',available:true,ownerTrainerId:'demo-trainer',published:false,
    clientIds:['demo-client-f'],content:rules,references:rules.map(r=>({id:r.id,version:'1',source:'synthetic-owned-trainer-scenario'}))};}};
}
export async function buildComplexComparison() {
  const {data,client,history}=createComplexScenario(),context=buildContext(data,[client.id]);
  context.sessionConstraints=[{clientId:client.id,timeBudgetMinutes:40,warmupMinutes:6,source:'synthetic-coach-request',version:'1'}];
  const common:ProviderRequest={requestId:'complex-comparison-v3-common',system:EXPLAINED_SYSTEM,kind:'generate',dialogue:[],message:{source:'text',text:COMPLEX_MESSAGE},
    targets:[{draftId:'draft-complex-v3',clientId:client.id,date:'2026-12-01',current:null}],context,responseContract:structuredClone(EXPLAINED_SCHEMA)};
  const scope={trainerId:'demo-trainer',clientIds:[client.id]},withKnowledge=structuredClone(common),withoutKnowledge=structuredClone(common);
  const method=syntheticMethodology();
  withKnowledge.contextBlocks=await new LayeredContextBuilder([...(new LayeredContextBuilder().sources.filter(s=>s.kind!=='methodology')),method]).build(scope,common);
  withoutKnowledge.contextBlocks=await new LayeredContextBuilder([new EmptyContextSource('knowledge'),new EmptyContextSource('examples'),method]).build(scope,common);
  const generation={maxCompletionTokens:8192,outputMode:'local' as const};
  const variants=[{variant:'without-knowledge',request:withoutKnowledge},{variant:'with-knowledge',request:withKnowledge}].map(v=>{
    const httpBody=structuredChatRequest(v.request,'openai/gpt-6-luna',generation),bytes=Buffer.byteLength(JSON.stringify(httpBody.messages));
    return{...v,httpBody,inputUtf8Bytes:bytes,forecastRub:(Math.ceil(bytes/4)*17.5+8192*68)/1e6,indicativeReserveRub:2};
  });
  const plan={version:'complex-comparison/v1',promptRevision:EXPLAINED_SYSTEM_REVISION,model:'openai/gpt-6-luna',syntheticOnly:true,paidCalls:0,executionAuthorized:false,
    generation,budgetRub:18,indicativePairReserveRub:4,requestIdIdenticalInModelPayload:true,
    accountingInstruction:'Use distinct ledger identities derived from plan hash and condition OUTSIDE model payload. Do not send per-variant tracking IDs to the model.',
    comparison:'Same client, source facts, session constraints, trainer methodology, system, date, schema and generation. Only knowledge/examples blocks differ.',
    scenario:{client,history},variants};
  return{...plan,approvalHash:createHash('sha256').update(JSON.stringify(plan)).digest('hex')};
}
export async function prepareComplexComparison() {
  const plan=await buildComplexComparison();
  const ledger=JSON.parse(await readFile(new URL('../../../../output/coachflow-ai-stage2/budget-ledger.json',import.meta.url),'utf8'));
  if(createHash('sha256').update(JSON.stringify(ledger.data)).digest('hex')!==ledger.sha256)throw Error('Financial journal checksum mismatch; no mutation attempted');
  const held=ledger.data.entries.reduce((s:number,e:{reservedMicros:number})=>s+e.reservedMicros,0)/1e6;
  await mkdir(COMPLEX_OUTPUT,{recursive:true});
  await writeFile(resolve(COMPLEX_OUTPUT,'plan.json'),JSON.stringify(plan,null,2)+'\n');
  await writeFile(resolve(COMPLEX_OUTPUT,'financial-readonly.json'),JSON.stringify({readOnly:true,heldReservesRub:held,ceilingRub:ledger.data.ceilingMicros/1e6,
    requiredPairReserveRub:4,headroomRub:ledger.data.ceilingMicros/1e6-held,fitsRetainedJournal:held+4<=ledger.data.ceilingMicros/1e6,
    note:'No reset, reservation, reconciliation or exception performed. Remote daily balance not queried.'},null,2)+'\n');
  return plan;
}
