import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { diagnoseJsonRecovery } from './jsonRecovery.ts';
import { validateRecoveredDiagnostic } from './validateRecovered.ts';
import { EXPLAINED_SCHEMA, EXPLAINED_SYSTEM, EXPLAINED_SYSTEM_V1, validateV3Narrative, materializeExplainedProgram } from '../server/programV3.ts';
import { ProgramMockProvider } from '../server/service.ts';
import { buildComplexComparison,createComplexScenario } from '../server/complexComparison.ts';
import type { ExplainedCandidate } from '../server/programV3.ts';
import type { ProviderRequest } from '../contracts.ts';

globalThis.fetch=async()=>{throw Error('No network or paid API calls in diagnostics tests');};
const read=(variant:string,name:string)=>readFileSync(new URL(`../../../../output/coachflow-ai-contract-v3/comparison-run/${variant}/${name}`,import.meta.url),'utf8');

test('valid JSON is unchanged, including whitespace and bracket characters inside escaped strings',()=>{
  const raw=' \n'+JSON.stringify({text:'literal ]} with "quotes" and \\ slash',nested:[{a:true}]})+'\t';
  const r=diagnoseJsonRecovery(raw,'stop');assert.equal(r.status,'unchanged');assert.equal(r.recoveredText,raw);assert.equal(r.removedClosers,0);
});

for(const suffix of [']','}',']}','}}','\n ] \t } \n'])test(`strict recovery permits only extra closers ${JSON.stringify(suffix)}`,()=>{
  const prefix=' '+JSON.stringify({a:[1,{s:'inside ]} '+String.fromCharCode(92)}],n:null});
  const r=diagnoseJsonRecovery(prefix+suffix,'stop');
  assert.equal(r.status,'recovered');assert.equal(r.recoveredText,prefix);assert.deepEqual(r.value,JSON.parse(prefix));
  assert.equal(r.applied,false);assert.equal(r.fieldsRepaired,false);assert.equal(r.removedSuffix,suffix);
});

for(const [name,raw,finish,refusal] of [
  ['fence','```json\n{"a":1}\n```','stop',false],
  ['leading prose','Ответ: {"a":1}]}','stop',false],
  ['second object','{"a":1}{"b":2}','stop',false],
  ['second array','{"a":1}[]','stop',false],
  ['trailing text','{"a":1}]} ignored','stop',false],
  ['missing close','{"a":[1,2]','stop',false],
  ['internal mismatch','{"a":[1,2}}]}','stop',false],
  ['invalid internal comma','{"a":1,}]}','stop',false],
  ['unterminated string','{"a":"hi }]}','stop',false],
  ['three extra closers','{"a":1}]}}','stop',false],
  ['array root','[{"a":1}]]}','stop',false],
  ['primitive root','1]}','stop',false],
  ['BOM','\uFEFF{"a":1}]}','stop',false],
  ['length finish','{"a":1}]}','length',false],
  ['refusal','{"a":1}]}','stop',true],
  ['duplicate key','{"a":1,"a":2}]}','stop',false],
  ['escaped duplicate key','{"a":1,"\\u0061":2}]}','stop',false],
  ['nested duplicate','{"a":{"b":1,"b":2}}]}','stop',false],
] as const)test(`refuse recovery: ${name}`,()=>{
  const r=diagnoseJsonRecovery(raw,finish,refusal);assert.equal(r.status,'refused');assert.equal(r.recoveredText,undefined);assert.equal(r.value,undefined);
});

for(const variant of ['without-knowledge','with-knowledge'])test(`saved ${variant}: only suffix removed; full v3 stays rejected; all errors remain visible`,()=>{
  const raw=read(variant,'model-output.txt'),request=JSON.parse(read(variant,'request.json')),provider=JSON.parse(read(variant,'provider-response.json'));
  assert.equal(request.system,EXPLAINED_SYSTEM_V1);
  const recovered=diagnoseJsonRecovery(raw,provider.finishReason);assert.equal(recovered.status,'recovered');assert.equal(recovered.removedSuffix,']}');
  assert.equal(recovered.recoveredText,raw.slice(0,-2));assert.equal(recovered.originalSha256,createHash('sha256').update(raw).digest('hex'));
  const before=JSON.stringify(recovered.value),r=validateRecoveredDiagnostic(recovered.value,request);
  assert.equal(JSON.stringify(recovered.value),before);assert.equal(r.fullV3Valid,false);assert.equal(r.coreProgramValid,true);
  const missingFields=r.issues.filter(i=>i.check==='schema:required'),aspects=r.issues.filter(i=>i.check==='required-aspect');
  assert.equal(missingFields.length,variant==='without-knowledge'?8:0);assert.equal(aspects.length,variant==='without-knowledge'?1:2);
  assert.equal(r.issues.length,variant==='without-knowledge'?9:2);
  const object=recovered.value as ExplainedCandidate;
  assert.equal(firstWeight(object),44.5);assert.equal(object.drafts[0].exercises[3].sets[0].seconds,38);
});
function firstWeight(c:ExplainedCandidate){return c.drafts[0].exercises[0].sets[0].weightKg;}

test('diagnostic does not invent missing fields or erase additional fields',()=>{
  const value={schemaVersion:'coachflow.ai/v3',drafts:[{draftId:'x',extra:'keep'}]};
  const before=JSON.stringify(value),request=JSON.parse(read('with-knowledge','request.json'));
  const result=validateRecoveredDiagnostic(value,request);assert.equal(result.fullV3Valid,false);assert.equal(JSON.stringify(value),before);
  assert.ok(result.issues.some(i=>i.check==='schema:required'));assert.ok(result.issues.some(i=>i.check==='schema:additionalProperties'));
});

test('заранее is not ранее; genuine historical assertions remain blocked',()=>{
  assert.doesNotThrow(()=>validateV3Narrative('Готовность к назначенной нагрузке на дату тренировки заранее неизвестна.',new Set(),400));
  assert.throws(()=>validateV3Narrative('Ранее клиент поднимал 44,5 кг.',new Set([44.5]),400),/Historical claims/);
  assert.throws(()=>validateV3Narrative('Раньше нагрузка была другой.',new Set(),400),/Historical claims/);
});

test('complex pair has identical HTTP payload except knowledge/examples; methodology is owned and equal',async()=>{
  const plan=await buildComplexComparison(),[a,b]=plan.variants;
  const strip=(r:ProviderRequest)=>({...r,contextBlocks:r.contextBlocks!.filter(x=>!['knowledge','examples'].includes(x.kind))});
  assert.deepEqual(strip(a.request),strip(b.request));assert.equal(a.request.requestId,b.request.requestId);
  assert.deepEqual(a.httpBody.messages[0],b.httpBody.messages[0]);
  assert.deepEqual(a.request.context,b.request.context);assert.equal(a.httpBody.max_completion_tokens,8192);
  assert.equal(a.request.context.sessionConstraints![0].timeBudgetMinutes,40);
  assert.equal(a.request.context.sessionConstraints![0].warmupMinutes,6);
  assert.equal(a.request.context.clients.length,1);assert.equal(a.request.context.clients[0].id,'demo-client-f');
  assert.equal(a.request.context.evidence.length,72);assert.equal(a.request.context.templates.length,0);
  const method=a.request.contextBlocks!.find(x=>x.kind==='methodology')!;
  assert.equal(method.available,true);assert.equal(method.references.length,3);
  const {approvalHash,...body}=plan;assert.equal(approvalHash,createHash('sha256').update(JSON.stringify(body)).digest('hex'));
  assert.deepEqual(plan,await buildComplexComparison());assert.equal(plan.executionAuthorized,false);assert.equal(plan.paidCalls,0);
});

test('synthetic plateau is local while other exercises progress; no historical RIR inferred',()=>{
  const {history}=createComplexScenario();
  const press=history.map(w=>w.sets.filter(s=>s.exerciseId.endsWith('000000000001')));
  assert.ok(press.every(sets=>sets.every(s=>s.weightKg===60)));
  assert.deepEqual(press[0].map(s=>s.reps),[10,9,8]);assert.deepEqual(press.at(-1)!.map(s=>s.reps),[9,8,7]);
  const rows=history.map(w=>w.sets.find(s=>s.exerciseId.endsWith('000000000018'))!);
  assert.ok(rows.at(-1)!.weightKg!>rows[0].weightKg!);assert.ok(rows.every(s=>s.rir===null));
});

test('unknown historical RIR allows conditional progression and a new target RIR',async()=>{
  const plan=await buildComplexComparison(),r=plan.variants[1].request;
  const result=await new ProgramMockProvider('v3').generate(r,{}),candidate=result.output as unknown as ExplainedCandidate;
  const row=candidate.drafts[0].exercises.find(e=>e.exerciseId.endsWith('000000000018'))!;
  row.reasonCode='small_progression';row.targetRir=3;row.recommendationReasons=['progression_proposal'];
  for(const s of row.sets){s.weightKg=47.5;s.reps=8;}
  row.modelExplanation.summary='Условно предлагаю повышение нагрузки при сохранении техники и целевого запаса.';
  row.modelExplanation.assumptions=['Если фактический запас окажется меньше цели, нагрузку следует скорректировать на занятии.'];
  assert.ok(r.context.evidence.filter(e=>e.exerciseId===row.exerciseId).every(e=>e.rir===null));
  const draft=materializeExplainedProgram(candidate,r)[0],validated=draft.exercises.find(e=>e.exerciseId===row.exerciseId)!;
  assert.equal(validated.sets[0].weightKg,47.5);assert.equal(validated.targetRir,3);assert.ok(validated.missingData.includes('historical_rir'));
  assert.ok(EXPLAINED_SYSTEM.includes('само по себе НЕ запрещает прогрессию'));
});

test('known time constraints can be explained numerically but unrelated numeric claims still fail',async()=>{
  const r=(await buildComplexComparison()).variants[0].request;
  const candidate=(await new ProgramMockProvider('v3').generate(r,{})).output as unknown as ExplainedCandidate;
  candidate.drafts[0].modelExplanation.summary='Предлагаю уложить протокол в 40 минут, включая 6 минут разминки; на рабочую часть и переходы остаётся 34 минуты.';
  assert.doesNotThrow(()=>materializeExplainedProgram(candidate,r));
  candidate.drafts[0].modelExplanation.summary='Предлагаю уложить протокол в 999 минут.';
  assert.throws(()=>materializeExplainedProgram(candidate,r),/Ungrounded numeric/);
});

test('revised prompt/schema have one root and mandatory timed/bodyweight aspects; saved schemas are unchanged',()=>{
  const old=JSON.parse(read('with-knowledge','request.json'));
  assert.deepEqual(old.responseContract,EXPLAINED_SCHEMA);
  assert.ok(EXPLAINED_SYSTEM.includes('ровно один корневой JSON-объект'));
  assert.ok(EXPLAINED_SYSTEM.includes('loadMode и trainingFormat'));
  assert.ok(EXPLAINED_SYSTEM.includes('аспекты не пропускай'));
});
