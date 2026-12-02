import type { Evidence, FixtureData, ProviderContext } from './contracts.ts';

export const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value;
export const daysBetween = (a: string, b: string) => (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000;

export function validateFixture(data: FixtureData) {
  if (!['synthetic','authorized'].includes(data.source) || !data.trainerId || data.source==='synthetic'&&data.trainerId!=='demo-trainer' || !validDate(data.asOf)) throw Error('Invalid authorized data provenance');
  const unique = (ids: string[]) => new Set(ids).size === ids.length;
  if (!unique(data.clients.map(c => c.id)) || !unique(data.catalog.map(c => c.id)) || !unique(data.history.map(w => w.id))) throw Error('Duplicate fixture identities');
  const catalog = new Map(data.catalog.map(e => [e.id, e]));
  for (const client of data.clients) {
    if ((data.source==='synthetic'&&!/^demo-client-[a-z]+$/.test(client.id)) || !client.id || !['strength','hypertrophy','fitness','return','beginner'].includes(client.goal) || !['kg','lb'].includes(client.preferredUnit)) throw Error('Invalid client');
    if ((data.source==='synthetic'&&!client.preferredExerciseIds.length) || !unique(client.preferredExerciseIds) || [...client.preferredExerciseIds, ...client.excludedExerciseIds].some(id => !catalog.has(id))) throw Error('Invalid fixture exercise references');
  }
  const seen = new Set<string>();
  for (const workout of data.history) {
    if (!data.clients.some(c => c.id === workout.clientId) || !validDate(workout.date) || workout.date > data.asOf) throw Error('Invalid fixture history identity/date');
    for (const set of workout.sets) {
      if (seen.has(set.id) || !catalog.has(set.exerciseId) || data.source==='synthetic'&&catalog.get(set.exerciseId)!.measurement !== set.measurement) throw Error('Invalid historical set identity');
      seen.add(set.id);
      if (set.weightKg !== null && (!Number.isFinite(set.weightKg) || set.weightKg < 0)) throw Error('Invalid historical weight');
      if (set.rpe !== null && (!Number.isFinite(set.rpe) || set.rpe < 0 || set.rpe > 10)) throw Error('Invalid historical RPE');
      if (set.rir !== undefined && set.rir !== null && (!Number.isFinite(set.rir) || set.rir < 0 || set.rir > 10)) throw Error('Invalid historical RIR');
      if (set.measurement === 'reps' ? !Number.isInteger(set.reps) || set.reps! <= 0 || set.seconds !== null : set.reps !== null || !Number.isFinite(set.seconds) || set.seconds! <= 0) throw Error('Invalid historical measurement');
    }
  }
  for (const template of data.templates) if (template.exerciseIds.some(id => !catalog.has(id))) throw Error('Invalid template exercise');
}

/** Only the selected clients, last six sessions each, and completed observations reach the provider. */
export function buildContext(data: FixtureData, clientIds: string[],options:{fullHistory?:boolean;historyLimit?:number}={}): ProviderContext {
  const selected = new Set(clientIds);
  const historyCounts: Record<string, number> = {};
  const evidence: Evidence[] = [];
  for (const clientId of selected) {
    const workouts = data.history.filter(w => w.clientId === clientId).sort((a,b) => a.date.localeCompare(b.date));
    historyCounts[clientId] = workouts.length;
    for (const workout of (options.fullHistory?workouts:workouts.slice(-(options.historyLimit??6)))) for (const set of workout.sets.filter(s => s.completed)) {
      evidence.push({ setId: set.id, workoutId: workout.id, clientId, date: workout.date,
        exerciseId: set.exerciseId, measurement: set.measurement, weightKg: set.weightKg, reps: set.reps, seconds: set.seconds, rpe: set.rpe,
        variationValue: set.variationValue ?? null, ...(set.rir === undefined ? {} : {rir: set.rir}) });
    }
  }
  return structuredClone({ source: data.source, asOf: data.asOf, catalog: data.catalog,
    clients: data.clients.filter(c => selected.has(c.id)), evidence, templates: data.templates, historyCounts,...(options.fullHistory?{historyWindow:null}:options.historyLimit?{historyWindow:options.historyLimit}: {}) });
}

export const latestEvidence = (context: ProviderContext, clientId: string, exerciseId: string, date: string) =>
  context.evidence.filter(e => e.clientId === clientId && e.exerciseId === exerciseId && e.date < date)
    .sort((a,b) => a.date.localeCompare(b.date)).at(-1);
