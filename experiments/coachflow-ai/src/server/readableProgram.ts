import type { ProviderContext, WorkoutDraft } from '../contracts.ts';
import type { ProgramDraft } from './program.ts';
import type { ExplainedDraft, ModelExplanation } from './programV3.ts';

const format = (value: number | null) => value === null ? 'не задано' : String(value).replace('.', ',');
const aspectLabels:Record<string,string>={selection:'выбор упражнения',load:'нагрузка',volume:'объём',rir:'целевой RIR',rest:'отдых',variation:'вариант выполнения'};
const formatLabels={straight:'обычные подходы',superset:'суперсет',circuit:'круг'};
const missingLabels: Record<string, string> = {
  working_weight: 'Внешний вес не измерен; не подставлен ноль.', historical_rir: 'Исторический RIR неизвестен; RPE не преобразован в RIR.',
  variation: 'Вариант выполнения не уточнён.', methodology: 'Персональная методология тренера не задана.',
  professional_sources: 'Проверенные научные ссылки недоступны: цитирование заблокировано.',
};
function modelLines(e: ModelExplanation): string[] {
  return [e.summary, ...e.decisions.map(d => `${d.aspects.map(a=>aspectLabels[a]).join(', ')}: ${d.text}`),
    'Условные допущения:', ...(e.assumptions.length ? e.assumptions : ['Не указаны моделью.']),
    'Гипотезы (не факты):', ...(e.hypotheses.length ? e.hypotheses : ['Не указаны моделью.']),
    'Предпочтения тренера:', ...(e.trainerPreferenceIds.length ? e.trainerPreferenceIds.map(id => `Подтверждённый источник методологии: ${id}`) : ['Не заявлены; предпочтения не выведены из молчания.'])];
}
/** Text-only local presentation. Model prose is kept verbatim and never used to generate history. */
export function renderProgram(draft: WorkoutDraft, context: ProviderContext): string {
  const rich = draft.schemaVersion === 'coachflow.ai/v3' ? draft as ExplainedDraft : draft.schemaVersion === 'coachflow.ai/v2' ? draft as ProgramDraft : undefined;
  const explained = draft.schemaVersion === 'coachflow.ai/v3' ? draft as ExplainedDraft : undefined;
  const lines = [`${draft.title} · ${draft.clientId} · ${draft.date}`, 'Черновик. Не сохранён. Требует проверки тренером.', '',
    'Объяснение модели для всей тренировки:', ...(explained ? modelLines(explained.modelExplanation) : ['В ответе этой версии объяснение модели не предусмотрено. Причины не додумываются сервером.']),
    'Предупреждения ко всей тренировке:',...draft.warnings.map(w=>w.message), ''];
  if(explained?.explanationValidation||explained?.exercises.some(e=>e.explanationValidation))lines.push('Часть пояснений не прошла проверку и скрыта. Назначения и ссылки на историю проверены отдельно.');
  for (const [index, e] of draft.exercises.entries()) {
    const meta = rich?.exercises[index], v3 = explained?.exercises[index];
    const catalog = context.catalog.find(c => c.id === e.exerciseId);
    lines.push(catalog?.name ?? e.exerciseId, `ID: ${e.exerciseId}`, 'Подтверждённая история:');
    if (!e.historyEvidence.length) lines.push('Выполненных подходов для этого упражнения/варианта нет.');
    for (const fact of e.historyEvidence) lines.push(`${fact.date}: ${fact.measurement === 'time' ? `${format(fact.seconds)} с` : `${format(fact.reps)} повт.`}; внешний вес ${fact.weightKg === null ? 'не записан' : format(fact.weightKg) + ' кг'}; RIR ${fact.rir==null?'неизвестен':format(fact.rir)}; источник ${fact.setId}.`);
    lines.push('Новое назначение (рекомендация):');
    e.sets.forEach((s, i) => lines.push(`Подход ${i + 1}: ${e.measurement === 'time' ? format(s.seconds) + ' с' : format(s.reps) + ' повт.'}; ${v3?.loadMode === 'bodyweight' && catalog?.loadProfile?.kind === 'bodyweight' ? 'собственный вес, без назначенного внешнего отягощения' : 'внешний вес ' + format(s.weightKg) + (s.weightKg === null ? '' : ' кг')}.`));
    lines.push(`Целевой RIR: ${format(meta?.targetRir ?? null)}. Отдых: ${e.restSeconds} с.`,
      `Вариант: ${meta?.variationValue===null||meta?.variationValue===undefined?'не уточнён':({narrow:'узкий',medium:'средний',wide:'широкий'}[meta.variationValue])}. Формат: ${v3?formatLabels[v3.trainingFormat.kind]:'не задан'}${v3?.trainingFormat.groupId ? ` (${v3.trainingFormat.groupId})` : ''}.`,
      'Объяснение модели:', ...(v3 ? modelLines(v3.modelExplanation) : ['Модель не передала свободное объяснение в этой версии; технические коды не заменяют объяснение.']),
      'Неизвестные данные:', ...(meta?.missingData.map(k => missingLabels[k] ?? k) ?? ['Не перечислены в этой версии.']),
      'Характеристики оборудования:', catalog?.loadProfile?.limits ? `Документированный диапазон ${catalog.loadProfile.limits.minimum}–${catalog.loadProfile.limits.maximum} кг; источник ${catalog.loadProfile.source}.`
        : 'Пределы и шаг нагрузки неизвестны; характеристики не выдуманы.',
      'Предупреждения:', ...e.warnings.map(w => w.message), ...(rich?.prescriptionReview?.issues.filter(i => i.exerciseId === e.exerciseId).map(i => `${i.severity === 'confirmation' ? 'Нужно подтверждение' : 'Проверить'}: ${i.message}`) ?? []), '');
  }
  if (rich?.prescriptionReview?.confirmationRequired) lines.push('ПРЕОБРАЗОВАНИЕ В ПЛАН ЗАБЛОКИРОВАНО: требуется отдельное подтверждение подозрительных назначений.');
  return lines.join('\n');
}
