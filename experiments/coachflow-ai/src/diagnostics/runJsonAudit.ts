import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { diagnoseJsonRecovery } from './jsonRecovery.ts';
import { validateRecoveredDiagnostic } from './validateRecovered.ts';
import { EXPLAINED_SYSTEM_V1, EXPLAINED_SYSTEM, EXPLAINED_SYSTEM_REVISION } from '../server/programV3.ts';

const output=fileURLToPath(new URL('../../../../output/coachflow-ai-json-diagnostics/',import.meta.url));
export async function runSavedResponseAudit(){
  const variants=['without-knowledge','with-knowledge'],records=[];
  await mkdir(output,{recursive:true});
  for(const variant of variants){
    const directory=new URL(`../../../../output/coachflow-ai-contract-v3/comparison-run/${variant}/`,import.meta.url);
    const raw=await readFile(new URL('model-output.txt',directory),'utf8');
    const provider=JSON.parse(await readFile(new URL('provider-response.json',directory),'utf8'));
    const request=JSON.parse(await readFile(new URL('request.json',directory),'utf8'));
    const http=JSON.parse(await readFile(new URL('http-response.json',directory),'utf8'));
    const sent=JSON.parse(await readFile(new URL('http-request.json',directory),'utf8'));
    assert.equal(http.body.choices[0].message.content,raw);assert.equal(provider.output,raw);
    assert.equal(request.system,sent.messages[0].content);assert.equal(request.system,EXPLAINED_SYSTEM_V1);
    JSON.parse(sent.messages[1].content); // Input was a valid single serialized payload.
    const recovery=diagnoseJsonRecovery(raw,provider.finishReason);
    const {value,recoveredText,...journal}=recovery;
    await writeFile(resolve(output,`${variant}.recovery-journal.json`),JSON.stringify(journal,null,2)+'\n');
    let validation:ReturnType<typeof validateRecoveredDiagnostic>|null=null;
    if(recoveredText!==undefined){
      assert.equal(raw.slice(0,recovery.prefixEnd!),recoveredText);
      await writeFile(resolve(output,`${variant}.diagnostic-recovered-response.txt`),recoveredText);
      validation=validateRecoveredDiagnostic(value,request);
      await writeFile(resolve(output,`${variant}.validation.json`),JSON.stringify(validation,null,2)+'\n');
    }
    const unchanged=await readFile(new URL('model-output.txt',directory),'utf8');assert.equal(unchanged,raw);
    records.push({variant,recovery:journal,validation,sourceContainsMalformedTailAlready:true,
      requestWasLocalMode:!Object.hasOwn(sent,'response_format'),responseFormatRequested:sent.response_format??null,
      originalSchemaValidJson:true,sourceUnchanged:true});
  }
  const report={date:'2026-11-30',diagnosticOnly:true,paidCalls:0,applied:false,records,
    promptAudit:{savedPromptsIdentical:true,matchPreviousSystemSource:true,malformedClosingExampleFound:false,
      rootContract:'One object with drafts array, additionalProperties=false; no instruction to emit trailing delimiters',
      confirmedInputAmbiguities:['Inherited prose asks for exercise names although response allows exerciseId only',
        'Unknown RIR=null is ambiguous between historical and proposed RIR',
        'Unknown effort must not imply proven readiness, but can be overread as a progression ban',
        'Required loadMode/trainingFormat and timed/bodyweight explanation aspects needed explicit reinforcement'],
      actualMalformedTailCause:'Unconfirmed; suffix already in upstream HTTP message.content, not appended by local formatting',
      revisedPrompt:EXPLAINED_SYSTEM_REVISION,
      schemaAndValidators:'No missing-field completion or relaxation of historical/source validation'},
    outputMode:'local retained; Timeweb-specific json_object/json_schema support for Luna not established by public docs'};
  await writeFile(resolve(output,'diagnostic-results.json'),JSON.stringify(report,null,2)+'\n');
  await writeFile(resolve(output,'revised-system-prompt.txt'),EXPLAINED_SYSTEM);
  const text=['CoachFlow AI — отдельная диагностика JSON, 30.11.2026','Платных вызовов: 0. Исходники неизменны. Рабочий контур не восстанавливает ответы.',
    'Правило: один корректный JSON-объект + исключительно один/два лишних закрывающих символа, допускается JSON whitespace. Ничего не достраивается и не нормализуется.',
    ...records.flatMap(r=>['',r.variant,`Восстановление: ${r.recovery.status}; удалён только хвост ${JSON.stringify(r.recovery.removedSuffix)}.`,
      `Первичная полная валидация v3: ${r.validation?.fullV3Valid?'PASS':'FAIL'}; ошибка: ${r.validation?.primaryError??'нет'}.`,
      `Отдельная проверка числового/каталожного/evidence-контура: ${r.validation?.coreProgramValid?'PASS':'FAIL'} (не допуск v3).`,
      ...((r.validation?.issues??[]).map(i=>`${i.path} | ${i.check} | ${i.message}`))]),
    '',JSON.stringify(report.promptAudit,null,2),
    'Корневая причина появления хвоста не доказана. Изменение промпта — уточнение подтверждённых неоднозначностей, а не проверенное на реальной Luna устранение дефекта.',
    'Повторный платный запрос не выполнялся. Успешное восстановление синтаксиса не означает соответствия контракту.'];
  await writeFile(resolve(output,'diagnostic-report.txt'),text.join('\n'));
  return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  globalThis.fetch=async()=>{throw Error('Offline diagnostics cannot call API');};
  const result=await runSavedResponseAudit();
  console.log(JSON.stringify({paidCalls:0,records:result.records.map(r=>({variant:r.variant,recovery:r.recovery.status,
    fullV3Valid:r.validation?.fullV3Valid,primaryError:r.validation?.primaryError,remainingIssues:r.validation?.issues.length}))},null,2));
}
