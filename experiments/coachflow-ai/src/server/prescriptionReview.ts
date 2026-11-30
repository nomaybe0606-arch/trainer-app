import type { CatalogExercise, ProviderRequest } from '../contracts.ts';
import type { ProgramDraft } from './program.ts';

export interface ReviewIssue {
  code: string; severity: 'warning' | 'confirmation'; exerciseId: string; message: string;
  evidenceIds: string[]; details: Record<string, string | number | null>;
}
export interface PrescriptionReview { policyVersion: 'local-review/v1'; confirmationRequired: boolean; issues: ReviewIssue[] }
export interface PrescriptionHints {
  exerciseId: string; loadMode: 'external' | 'bodyweight' | 'assisted' | 'unknown';
  format: 'straight' | 'superset' | 'circuit'; groupId: string | null; restExplained: boolean;
}
export class ImpossiblePrescription extends Error {}
export class PrescriptionConfirmationRequired extends Error {}
export function reviewedLoadProfile(exercise: CatalogExercise) {
  const p = exercise.loadProfile;
  if (!p) return undefined;
  if (!['external', 'bodyweight', 'assisted', 'unknown'].includes(p.kind) || !p.source?.trim() || !p.version?.trim()) throw Error('Catalog load provenance missing');
  if (p.limits) {
    const l = p.limits;
    if (l.unit !== 'kg' || !Number.isFinite(l.minimum) || l.minimum < 0 || !Number.isFinite(l.maximum) || l.maximum < l.minimum
      || l.increment !== null && (!Number.isFinite(l.increment) || l.increment <= 0)) throw Error('Invalid trusted equipment limits');
  }
  return p;
}

/** Review thresholds are heuristics, not professional progression ceilings or equipment capacities. */
export function reviewPrescriptions(draft: ProgramDraft, request: ProviderRequest, hints: readonly PrescriptionHints[] = []): PrescriptionReview {
  const issues: ReviewIssue[] = [];
  for (const e of draft.exercises) {
    const catalog = request.context.catalog.find(c => c.id === e.exerciseId)!;
    const profile = reviewedLoadProfile(catalog), hint = hints.find(h => h.exerciseId === e.exerciseId);
    const history = request.context.evidence.filter(f => f.clientId === draft.clientId && f.exerciseId === e.exerciseId
      && f.date < draft.date && (f.variationValue ?? null) === e.variationValue);
    const last = [...history].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
    const add = (code: string, severity: ReviewIssue['severity'], message: string, details: ReviewIssue['details'] = {}) =>
      issues.push({code, severity, exerciseId: e.exerciseId, message, evidenceIds: last ? [last.setId] : [],
        details: {equipment: catalog.equipment, loadKind: profile?.kind ?? 'unknown', canonicalUnit: 'kg', ...details}});
    if (hint?.loadMode === 'bodyweight' && profile?.kind !== 'bodyweight') add('load_kind_unverified', 'confirmation', 'Собственный вес указан моделью, но тип нагрузки не подтверждён каталогом.');
    if (hint?.loadMode === 'assisted' && profile?.kind !== 'assisted') add('assistance_kind_unverified', 'confirmation', 'Режим ассистирования не подтверждён серверными данными каталога.');
    if (hint?.loadMode === 'bodyweight' && e.sets.some(s => s.weightKg !== null && s.weightKg !== 0)) throw new ImpossiblePrescription('Bodyweight-only prescription has external load');
    for (const s of e.sets) {
      if (s.weightKg === null) continue;
      if (profile?.limits && (s.weightKg < profile.limits.minimum || s.weightKg > profile.limits.maximum)) throw new ImpossiblePrescription('Prescription exceeds documented equipment limits');
      if (profile?.limits?.increment) {
        const step = (s.weightKg - profile.limits.minimum) / profile.limits.increment;
        if (Math.abs(step - Math.round(step)) > 1e-6 && !issues.some(i => i.exerciseId === e.exerciseId && i.code === 'equipment_step'))
          add('equipment_step', 'confirmation', 'Вес не совпадает с документированным шагом оборудования; уточнить доступный способ нагрузки.', {weightKg: s.weightKg, incrementKg: profile.limits.increment});
      }
    }
    const weights = e.sets.flatMap(s => s.weightKg === null ? [] : [s.weightKg]);
    if(profile?.kind==='assisted'&&last&&weights.some(w=>w!==last.weightKg))add('assistance_direction','warning','Изменяется величина ассистирования: увеличение числа не означает увеличение внешнего сопротивления.');
    if (last?.weightKg && weights.length) {
      const maximum = Math.max(...weights), ratio = maximum / last.weightKg;
      const knownRir = last.rir ?? null;
      const previous = request.targets.find(t => t.draftId === draft.id)?.current?.exercises.find(x => x.exerciseId === e.exerciseId) as {targetRir?: number | null} | undefined;
      const targetComparisonRir = previous?.targetRir ?? knownRir;
      const comparedReps = Math.max(...e.sets.filter(s=>s.weightKg===maximum).flatMap(s => s.reps === null ? [] : [s.reps]));
      const fewerReps = last.reps !== null && Number.isFinite(comparedReps) && comparedReps < last.reps;
      const info = {baselineKg: last.weightKg, proposedMaxKg: maximum, ratio, baselineReps: last.reps,
        proposedRepsAtMaxLoad: Number.isFinite(comparedReps) ? comparedReps : null, observedRir: knownRir,
        targetRir: e.targetRir, priorDraftTargetRir: previous?.targetRir ?? null};
      if (ratio >= 4) add('load_scale_anomaly', 'confirmation', 'Резкое изменение масштаба веса относительно истории: проверить единицы и ввод; назначение удержано до подтверждения.', info);
      else if (Math.abs(ratio - 2.2046226218) < .025 || Math.abs(ratio - 1 / 2.2046226218) < .01)
        add('possible_unit_mix', 'confirmation', 'Соотношение похоже на пересчёт кг/фунтов, хотя все weightKg уже должны быть в кг.', info);
      else if (ratio >= 1.5) add('large_load_change', fewerReps ? 'warning' : 'confirmation',
        fewerReps ? 'Значительный рост веса сочетается со снижением повторений; возможность нагрузки всё равно требует оценки тренера.'
          : 'Значительный рост веса без снижения повторений; подтвердить назначение.', info);
      if (ratio > 1 && !fewerReps && targetComparisonRir !== null && e.targetRir !== null && e.targetRir > targetComparisonRir)
        add('load_and_rir_increase', 'confirmation', 'Вес повышен без снижения повторений и с увеличением целевого запаса; подтвердить сочетание параметров.', info);
    }
    if (e.restSeconds === 0 && (!hint || hint.format === 'straight' || !hint.groupId || !hint.restExplained))
      add('zero_rest_context', 'warning', 'Нулевой отдых не запрещён, но связь с форматом и обоснование перехода требуют проверки.');
    else if (e.restSeconds > 0 && e.restSeconds < 30 && e.sets.some(s => s.reps !== null && s.reps <= 6) && (e.targetRir ?? 10) <= 2 && hint?.format !== 'superset')
      add('short_rest_high_effort', 'warning', 'Короткий отдых сочетается с малым числом повторений и низким целевым RIR; проверить замысел протокола.');
  }
  return {policyVersion: 'local-review/v1', confirmationRequired: issues.some(i => i.severity === 'confirmation'), issues};
}
export function assertPrescriptionPreviewAllowed(draft: {prescriptionReview?: PrescriptionReview}) {
  if (draft.prescriptionReview?.confirmationRequired) throw new PrescriptionConfirmationRequired('Coach confirmation required; application preview blocked');
}
