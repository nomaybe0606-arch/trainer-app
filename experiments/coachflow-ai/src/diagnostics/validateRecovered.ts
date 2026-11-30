import Ajv from 'ajv';
import type { ProviderRequest } from '../contracts.ts';
import { EXPLAINED_SCHEMA, ASPECTS, materializeExplainedProgram, validateModelExplanation, validateV3Narrative } from '../server/programV3.ts';
import type { ExplainedCandidate, ModelExplanation } from '../server/programV3.ts';
import { materializeProgram, PROGRAM_SCHEMA } from '../server/program.ts';
import type { ProgramCandidate, ProgramExercise } from '../server/program.ts';

export interface DiagnosticIssue { path: string; check: string; message: string }
const message = (e: unknown) => e instanceof Error ? e.message : String(e);
// Existing ESLint dependency AJV 6. Only the draft-07-compatible keywords actually
// used by this schema are checked here; the original schema and working validator stay intact.
const diagnosticSchema = {...EXPLAINED_SCHEMA, $schema: 'http://json-schema.org/draft-07/schema#'};
const ajv = new Ajv({allErrors: true, jsonPointers: true, useDefaults:false, coerceTypes:false, removeAdditional:false});
const checkSchema = ajv.compile(diagnosticSchema);
export function validateRecoveredDiagnostic(value: unknown, request: ProviderRequest) {
  const before = JSON.stringify(value), issues: DiagnosticIssue[] = [];
  let primaryError: string | null = null, fullV3Valid = false, coreProgramValid = false;
  try { materializeExplainedProgram(value, request); fullV3Valid = true; } catch (e) { primaryError = message(e); }
  if (!checkSchema(value)) for (const error of checkSchema.errors ?? []) {
    const property = error.keyword === 'required' ? '/' + (error.params as {missingProperty: string}).missingProperty : '';
    issues.push({path: error.dataPath + property, check: `schema:${error.keyword}`, message: error.message ?? 'Schema error'});
  }
  const candidate = value as ExplainedCandidate;
  if (candidate?.schemaVersion === 'coachflow.ai/v3' && Array.isArray(candidate.drafts)) {
    try {
      const projected: ProgramCandidate = {schemaVersion: 'coachflow.ai/v2', drafts: candidate.drafts.map(d => ({draftId: d.draftId, clientId: d.clientId, date: d.date,
        exercises: d.exercises.map(e => Object.fromEntries(PROGRAM_SCHEMA.$defs.exercise.required.map(k => [k, e[k as keyof typeof e]])) as unknown as ProgramExercise)}))};
      materializeProgram(projected, request);coreProgramValid = true;
    } catch (e) { issues.push({path: '/drafts', check: 'existing-core-program-validator', message: message(e)}); }
    const inspect = (ex: ModelExplanation, path: string, evidence: string[], exercises: ProgramExercise[], exerciseLevel: boolean, clientId: string) => {
      if (!ex || !Array.isArray(ex.decisions)||ex.decisions.some(d=>!d||!Array.isArray(d.aspects))
        ||![ex.evidenceIds,ex.assumptions,ex.hypotheses,ex.trainerPreferenceIds].every(Array.isArray)
        ||exercises.some(e=>!e||!Array.isArray(e.sets))) return; // Malformed shape is already reported by the schema.
      const aspects = new Set(ex.decisions.flatMap(d => Array.isArray(d.aspects) ? d.aspects : []));
      if (exerciseLevel) for (const required of ['load', 'volume', 'rir', 'rest']) if (!aspects.has(required as typeof ASPECTS[number]))
        issues.push({path: path + '/decisions', check: 'required-aspect', message: `Missing significant prescription explanation: ${required}`});
      try { validateModelExplanation(ex, request, evidence, exercises, exerciseLevel, clientId); }
      catch (e) { if (message(e) !== 'Missing significant prescription explanation') issues.push({path, check: 'existing-explanation-validator', message: message(e)}); }
      const numbers = new Set(exercises.flatMap(e => [e.sets.length, e.restSeconds, e.targetRir, ...e.sets.flatMap(s => [s.weightKg, s.reps, s.seconds])]).filter(n => n !== null));
      for (const c of request.context.sessionConstraints ?? []) if (c.clientId === clientId) { numbers.add(c.timeBudgetMinutes);numbers.add(c.warmupMinutes);numbers.add(c.timeBudgetMinutes-c.warmupMinutes); }
      const texts: Array<[string, unknown, number]> = [[path + '/summary', ex.summary, 1000],
        ...ex.decisions.map((d, i) => [path + `/decisions/${i}/text`, d.text, 800] as [string, unknown, number]),
        ...(ex.assumptions ?? []).map((s, i) => [path + `/assumptions/${i}`, s, 400] as [string, unknown, number]),
        ...(ex.hypotheses ?? []).map((s, i) => [path + `/hypotheses/${i}`, s, 400] as [string, unknown, number])];
      for (const [p, text, maximum] of texts) try { validateV3Narrative(text, numbers, maximum); }
      catch (e) { issues.push({path: p, check: 'existing-narrative-validator', message: message(e)}); }
    };
    for (const [i, d] of candidate.drafts.entries()) {
      if (!d||!Array.isArray(d.exercises)||d.exercises.some(e=>!e)) continue;
      inspect(d.modelExplanation, `/drafts/${i}/modelExplanation`, d.exercises.flatMap(e => e.evidenceIds ?? []), d.exercises, false, d.clientId);
      for (const [j, e] of d.exercises.entries()) inspect(e.modelExplanation, `/drafts/${i}/exercises/${j}/modelExplanation`, e.evidenceIds ?? [], [e], true, d.clientId);
    }
  }
  if (JSON.stringify(value) !== before) throw Error('Diagnostic must never mutate recovered data');
  const preciseIssues=issues.filter(i=>!(i.check==='existing-explanation-validator'&&issues.some(j=>j.check==='existing-narrative-validator'&&j.path.startsWith(i.path+'/')&&j.message===i.message)));
  return {diagnosticOnly: true, applied: false, fullV3Valid, primaryError, coreProgramValid, issues:preciseIssues,
    caveat: 'Read-only diagnostic collection is not admission. The full existing v3 validator remains authoritative; dependent checks cannot validate absent field values.',
    schemaDiagnostic: 'AJV6, draft-07-compatible subset of unchanged v3 schema; no normalization/defaults/coercion/removal'};
}
