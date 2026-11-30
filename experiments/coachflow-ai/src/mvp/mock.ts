import type {AiProvider,ProviderRequest,ProviderResult} from '../contracts.ts';
import {ProgramMockProvider} from '../server/service.ts';
import {EXPLAINED_SCHEMA} from '../server/programV3.ts';
import type {ExplainedCandidate,ExplainedDraft} from '../server/programV3.ts';
import {compactCandidate} from '../server/compactProgram.ts';
/** Offline interaction adapter. The selected future real model remains Luna; no network fallback exists. */
export class MvpMockProvider implements AiProvider {
 readonly id='mock' as const;readonly model='mock-luna-mvp';
 async generate(r:Readonly<ProviderRequest>,options:Parameters<AiProvider['generate']>[1]):Promise<ProviderResult>{
  const text=r.message.text.toLowerCase();if(text.includes('/ошибка'))throw Error('Тестовая техническая ошибка. Кредиты не списаны.');
  const question=/почему|объясни|обоснован|расскажи/.test(text),volume=/подход|объ[её]м/.test(text),lighter=/легче|разгруз|сниз[ьи].*(?:вес|нагруз)/.test(text),rest=/отдых/.test(text);
  if(r.kind==='revise'&&volume&&!/меньше|уменьш|сократ|сниз[ьи].*объ[её]м/iu.test(text)&&!question)throw Error('Mock пока умеет уменьшать число подходов; точное назначение другого объёма не подключено.');
  if(r.kind==='revise'&&!question&&!volume&&!lighter&&!rest)throw Error('Mock поддерживает уточнения: «меньше подходов», «сделай легче», «отдых 120 секунд» или «объясни программу».');
  const request:ProviderRequest={...structuredClone(r),responseContract:structuredClone(EXPLAINED_SCHEMA)};
  if(r.kind==='revise')request.message.text=volume?'меньше подходов':lighter?'легче':'меньше подходов';
  const result=await new ProgramMockProvider('v3').generate(request,options),candidate=result.output as unknown as ExplainedCandidate;
  for(const [i,d]of candidate.drafts.entries()){
   const current=r.targets[i].current as ExplainedDraft|null;
   const selected=r.context.catalog.filter(c=>text.includes(c.name.toLowerCase())||(/жим/.test(text)&&/жим/i.test(c.name))||(/тяг/.test(text)&&/тяг/i.test(c.name))||(/хип/.test(text)&&/хип/i.test(c.name))||(/планк/.test(text)&&/планк/i.test(c.name))).map(c=>c.id);
   if(current&&selected.length&&!current.exercises.some(e=>selected.includes(e.exerciseId)))throw Error('Уточните упражнение: указанного движения нет в этой тренировке.');
   if(current)for(const e of d.exercises){
    const prior=current.exercises.find(p=>p.exerciseId===e.exerciseId)!;
    if(question||rest||selected.length&&!selected.includes(e.exerciseId)){
     e.sets=structuredClone(prior.sets);e.restSeconds=prior.restSeconds;e.reasonCode=prior.reasonCode;e.variationValue=prior.variationValue;e.targetRir=prior.targetRir;
     e.evidenceIds=[...prior.evidenceIds];e.modelExplanation=structuredClone(prior.modelExplanation);e.loadMode=prior.loadMode;e.trainingFormat=structuredClone(prior.trainingFormat);
    }
    if(rest&&(!selected.length||selected.includes(e.exerciseId))){
     const n=text.match(/отдых\s*(?:до|по|на|:)?\s*(\d+)\s*(?:с|сек)/);if(!n)throw Error('Укажите отдых в секундах, например «отдых 120 секунд».');
     e.restSeconds=Number(n[1]);e.modelExplanation.decisions=e.modelExplanation.decisions.map(x=>({...x,aspects:x.aspects.filter(a=>a!=='rest')})).filter(x=>x.aspects.length);
     e.modelExplanation.decisions.push({aspects:['rest'],text:`Предлагаю отдых ${e.restSeconds} секунд; переносимость и время занятия необходимо проверить.`});
    }
   }
   const priority=text.match(/Для текущего клиента приоритет:\s*([^.]*)/iu)?.[1]??'';
   if(!current&&priority){const wanted=/груд/iu.test(priority)?/груд/iu:/ног|ягодиц/iu.test(priority)?/ног|ягодиц|квадриц/iu:/спин/iu;d.exercises.sort((a,b)=>Number(wanted.test(r.context.catalog.find(c=>c.id===b.exerciseId)!.muscleGroup))-Number(wanted.test(r.context.catalog.find(c=>c.id===a.exerciseId)!.muscleGroup)));}
   d.modelExplanation.summary=question?'Поясняю назначение: нагрузка — ориентир из подтверждённой истории, запас и объём — рекомендации для проверки тренером. При отсутствии истории внешний вес не придуман.':
    r.kind==='revise'?'Обновил указанный черновик с учётом уточнения. Проверьте назначение перед сохранением.':'Предлагаю тренировку для проверки тренером. Внешний вес опирается на доступную историю; неизвестные данные не заполнены предположениями.';
   if(r.kind==='revise'&&!question)for(const e of d.exercises)if(!selected.length||selected.includes(e.exerciseId))e.modelExplanation.summary=volume?'Предлагаю уменьшить число рабочих подходов; нагрузку и переносимость оценивает тренер.':lighter?'Предлагаю облегчённое назначение; проверьте технику и фактический запас.':e.modelExplanation.summary;
  }
  for(const d of candidate.drafts){const priority=text.match(/Для текущего клиента приоритет:\s*([^.]*)/iu)?.[1];if(priority&&r.kind==='generate')d.modelExplanation.summary=`Приоритет в этой программе: ${priority}. Нагрузка опирается на доступную историю; при отсутствии измерений вес не назначен.`;}
  const output=compactCandidate(candidate);
  return{output,model:this.model,finishReason:'stop',usage:{inputTokens:Math.ceil(Buffer.byteLength(JSON.stringify(r))/4),outputTokens:Math.ceil(Buffer.byteLength(JSON.stringify(output))/4),reasoningTokens:0,cacheReadTokens:0,cacheWriteTokens:0,source:'estimated'}};
 }
}
