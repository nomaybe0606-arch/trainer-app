import type { CandidateResponse, DraftExercise, DraftWarning, ProviderRequest, ReasonCode, WorkoutDraft } from './contracts.ts';
import { daysBetween, latestEvidence, validDate } from './context.ts';

function requireValue(condition: unknown, message: string): asserts condition { if (!condition) throw Error('Invalid AI response: ' + message); }
function object(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  requireValue(value !== null && typeof value === 'object' && !Array.isArray(value), 'object required');
  requireValue([Object.prototype,null].includes(Object.getPrototypeOf(value)), 'plain JSON object required');
  requireValue(Object.values(Object.getOwnPropertyDescriptors(value)).every(d=>'value' in d), 'accessors are not JSON');
  requireValue(Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)), 'unexpected or missing fields');
}
const finite = (n: unknown, min = 0, max = Infinity): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const array = (value: unknown, min: number, max: number): value is unknown[] => Array.isArray(value) && value.length >= min && value.length <= max;
const reasons: ReasonCode[] = ['repeat_last_load','small_progression','reduce_load','first_exposure'];

/** Do not accept historical values or arbitrary historical prose from the model. */
export function validateResponse(raw: unknown, request: ProviderRequest, options:{allowProgressionRepChange?:boolean}={}): CandidateResponse {
  object(raw, ['schemaVersion','drafts']);
  requireValue(raw.schemaVersion === 'coachflow.ai/v1' && array(raw.drafts, request.targets.length, request.targets.length), 'schema/target coverage');
  const seen = new Set<string>();
  for (const draft of raw.drafts) {
    object(draft, ['draftId','clientId','date','exercises']);
    const target = request.targets.find(t => t.draftId === draft.draftId);
    requireValue(target && !seen.has(target.draftId), 'duplicate or out-of-scope draft'); seen.add(target.draftId);
    requireValue(draft.clientId === target.clientId && draft.date === target.date && validDate(target.date), 'client/date cannot be reassigned');
    requireValue(array(draft.exercises, 1, 24), 'exercise count');
    const client = request.context.clients.find(c => c.id === target.clientId)!;
    const used = new Set<string>();
    for (const entry of draft.exercises) {
      object(entry, ['exerciseId','measurement','weightUnit','sets','restSeconds','reasonCode','evidenceIds']);
      const exercise = request.context.catalog.find(e => e.id === entry.exerciseId);
      requireValue(exercise && !used.has(exercise.id), 'unknown/duplicate exercise'); used.add(exercise.id);
      requireValue(!client.excludedExerciseIds.includes(exercise.id) && (client.availableEquipment.includes(exercise.equipment)||request.context.source==='authorized'&&client.equipmentAvailability==='unknown'), 'exercise conflicts with explicit client constraints');
      const current=target.current?.exercises.find(e=>e.exerciseId===entry.exerciseId);
      requireValue((request.context.source==='authorized'?(entry.measurement==='reps'||entry.measurement==='time'):entry.measurement===exercise.measurement) && entry.weightUnit === (current?.weightUnit??client.preferredUnit), 'measurement/unit mismatch');
      requireValue(finite(entry.restSeconds,0,3600) && Number.isInteger(entry.restSeconds), 'rest');
      requireValue(typeof entry.reasonCode === 'string' && reasons.includes(entry.reasonCode as ReasonCode), 'unsupported rationale');
      requireValue(array(entry.evidenceIds,0,1) && entry.evidenceIds.every(id => typeof id === 'string'), 'evidence identifiers');
      const last = latestEvidence(request.context, target.clientId, exercise.id, target.date);
      if (last) requireValue(entry.evidenceIds.length === 1 && entry.evidenceIds[0] === last.setId && entry.reasonCode !== 'first_exposure', 'evidence must cite latest eligible observation for this client/exercise');
      else requireValue(entry.evidenceIds.length === 0 && entry.reasonCode === 'first_exposure', 'no invented history or cross-client evidence');
      requireValue(array(entry.sets,1,20), 'set count');
      for (const set of entry.sets) {
        object(set, ['weightKg','reps','seconds']);
        requireValue(set.weightKg === null || finite(set.weightKg), 'canonical nonnegative kg');
        requireValue(entry.measurement === 'reps'
          ? finite(set.reps,1,200) && Number.isInteger(set.reps) && set.seconds === null
          : set.reps === null && finite(set.seconds,Number.MIN_VALUE,3600), 'reps XOR seconds');
        if (!last) requireValue(set.weightKg === null, 'unknown working weight must stay null');
        if (last) {
          if (last.weightKg === null) requireValue(set.weightKg === null, 'do not invent unmeasured weight');
          else {
            requireValue(finite(set.weightKg), 'measured weight must remain a number');
            if(entry.reasonCode==='repeat_last_load')requireValue(set.weightKg===last.weightKg,'repeat external weight');
            if(entry.reasonCode==='reduce_load')requireValue(set.weightKg<=last.weightKg,'reduction external weight');
            if(entry.reasonCode==='small_progression'&&entry.measurement==='time')requireValue(set.weightKg===last.weightKg,'do not progress weight and seconds together');
          }
          const value = entry.measurement === 'time' ? set.seconds as number : set.weightKg;
          const baseline = entry.measurement === 'time' ? last.seconds : last.weightKg;
          if (entry.reasonCode === 'repeat_last_load') requireValue(value === baseline, 'repeat must match actual baseline');
          if (entry.reasonCode === 'reduce_load') requireValue(value === null && baseline === null || finite(value) && baseline !== null && value <= baseline, 'reduction cannot increase historical baseline');
          if (entry.reasonCode === 'small_progression') {
            requireValue(finite(value) && baseline !== null && baseline > 0 && value > baseline, 'progression must be a recommendation above the observed baseline');
            requireValue(options.allowProgressionRepChange || entry.measurement !== 'reps' || set.reps === last.reps, 'no progression comparison across different repetitions');
          }
        }
      }
    }
  }
  return structuredClone(raw) as unknown as CandidateResponse;
}

export function materializeDrafts(candidate: CandidateResponse, request: ProviderRequest): WorkoutDraft[] {
  return candidate.drafts.map(draft => {
    const target = request.targets.find(t => t.draftId === draft.draftId)!;
    const total = request.context.historyCounts[draft.clientId] ?? 0;
    const warnings: DraftWarning[] = [{ code:'coach_review_required', message:'Экспериментальный черновик: проверить технику, переносимость и нагрузку до назначения.' }];
    if (!total) warnings.push({code:'no_history',message:'Истории нет. Рабочие веса не измерены и оставлены пустыми.'});
    else if (total < 3) warnings.push({code:'sparse_history',message:'Мало тренировок для устойчивого вывода о нагрузке.'});
    const historyWindow=request.context.historyWindow===null?null:request.context.historyWindow??6;
    if (historyWindow!==null&&total>historyWindow) warnings.push({code:'history_window',message:`Использованы последние ${historyWindow} занятий; это не полная история.`});
    const exercises: DraftExercise[] = draft.exercises.map(entry => {
      const last = latestEvidence(request.context, draft.clientId, entry.exerciseId, draft.date);
      const entryWarnings: DraftWarning[] = [];
      if(request.context.source==='authorized'&&request.context.clients.find(c=>c.id===draft.clientId)?.equipmentAvailability==='unknown')entryWarnings.push({code:'equipment_unknown',message:'Доступность оборудования не подтверждена; проверьте её перед занятием.'});
      if (!last) entryWarnings.push({code:'no_exercise_history',message:'Для этого упражнения нет подтверждённых выполненных подходов. Вес выбирает тренер.'});
      if (last && daysBetween(last.date, draft.date) > 21) entryWarnings.push({code:'stale_history',message:'Последний результат старше 21 дня; актуальную нагрузку нужно перепроверить.'});
      const descriptions: Record<ReasonCode,string> = {
        first_exposure:'Первое назначение без истории: ориентир веса не придуман, поле пустое.',
        repeat_last_load:'Нагрузка взята как ориентир из последнего подтверждённого подхода. План повторов остаётся предложением.',
        small_progression:'Предложен небольшой шаг относительно подтверждённого результата при том же числе повторов.',
        reduce_load:'Предложена сниженная нагрузка относительно подтверждённого ориентира; это новый план, а не исторический факт.',
      };
      return { ...entry, explanation: descriptions[entry.reasonCode], historyEvidence: last ? [structuredClone(last)] : [], warnings: entryWarnings };
    });
    return {schemaVersion:'coachflow.ai/v1',id:draft.draftId,clientId:draft.clientId,date:draft.date,
      title:`Черновик · ${request.context.clients.find(c=>c.id===draft.clientId)!.goal} · ${draft.date}`,
      revision:(target.current?.revision ?? 0)+1,status:'unreviewed',persisted:false,exercises,warnings};
  });
}
