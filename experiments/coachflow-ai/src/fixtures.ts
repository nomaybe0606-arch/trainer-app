import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { CatalogExercise, DemoClient, FixtureData, Goal, HistoryWorkout } from './contracts.ts';

export const SEED_FILE = 'supabase/migrations/20260729120000_expand_standard_exercise_library_to_200.sql';
export const exerciseId = (seed: number) => `33333333-3333-4333-8333-${String(seed).padStart(12, '0')}`;

/** Read SQL as text only. No SQL execution, Supabase SDK, credentials or network. */
export function createFixtures(): FixtureData {
  const sql = readFileSync(new URL('../../../' + SEED_FILE, import.meta.url), 'utf8');
  if (!sql.includes("'33333333-3333-4333-8333-' || lpad(seed_no::text, 12, '0')")) throw Error('Seed identity formula changed; review catalog');
  const selected = new Set([1, 18, 60, 65, 76, 100, 112, 129, 150]);
  const catalog: CatalogExercise[] = [...sql.matchAll(/\((\d+),\s*'([^'\r\n]+)'\)/g)]
    .filter(match => selected.has(Number(match[1])))
    .map(match => {
      const [name, muscleGroup, equipment, pattern, goal, tags, variation] = match[2].split('|');
      if (!['none', 'grip_width', 'stance_width'].includes(variation)) throw Error('Unknown catalog variation');
      const seedNumber = Number(match[1]);
      return { id: exerciseId(seedNumber), seedNumber, name, muscleGroup, equipment, pattern, goal,
        safetyTags: tags.split(','), variationType: variation as CatalogExercise['variationType'],
        measurement: seedNumber === 129 || seedNumber === 150 ? 'time' : 'reps' };
    });
  if (catalog.length !== selected.size) throw Error('Reviewed catalog subset changed');
  const profiles: Array<{ goal: Goal; experience: string; seeds: number[]; sessions: number; lastDate: string; interval: number; unit: DemoClient['preferredUnit'] }> = [
    { goal: 'strength', experience: '2 года', seeds: [1, 18, 100, 129], sessions: 10, lastDate: '2026-11-23', interval: 3, unit: 'kg' },
    { goal: 'hypertrophy', experience: '4 года', seeds: [100, 112, 18, 60, 129], sessions: 6, lastDate: '2026-11-22', interval: 4, unit: 'lb' },
    { goal: 'fitness', experience: '2 месяца', seeds: [76, 1, 150, 129], sessions: 3, lastDate: '2026-11-21', interval: 5, unit: 'kg' },
    { goal: 'return', experience: '1 год; перерыв после отпуска', seeds: [76, 18, 129], sessions: 1, lastDate: '2026-10-03', interval: 7, unit: 'kg' },
    { goal: 'beginner', experience: 'первое занятие', seeds: [76, 1, 129], sessions: 0, lastDate: '2026-11-24', interval: 7, unit: 'kg' },
  ];
  const clients: DemoClient[] = profiles.map((p, i) => ({
    id: `demo-client-${String.fromCharCode(97 + i)}`, alias: `Вымышленный клиент ${i + 1}`, goal: p.goal,
    experience: p.experience, preferredUnit: p.unit, preferredExerciseIds: p.seeds.map(exerciseId),
    availableEquipment: [...new Set(p.seeds.map(seed => catalog.find(e => e.seedNumber === seed)!.equipment))],
    excludedExerciseIds: i === 3 ? [exerciseId(112)] : [],
    notes: i === 4 ? 'Рабочие веса ещё не измерялись; сначала оценка тренером.' : 'Синтетический профиль, не реальный человек.',
  }));
  const history: HistoryWorkout[] = [];
  profiles.forEach((p, i) => {
    const client = clients[i];
    for (let session = 0; session < p.sessions; session++) {
      const day = new Date(p.lastDate + 'T00:00:00Z'); day.setUTCDate(day.getUTCDate() - (p.sessions - 1 - session) * p.interval);
      const workoutId = `${client.id}/workout-${session + 1}`;
      const workout: HistoryWorkout = { id: workoutId, clientId: client.id, date: day.toISOString().slice(0, 10), sets: [] };
      for (const seed of p.seeds) {
        const exercise = catalog.find(e => e.seedNumber === seed)!;
        for (let set = 1; set <= (i < 2 ? 3 : 2); set++) {
          const base = seed === 100 ? 70 : seed === 18 ? 35 : seed === 1 ? 40 : seed === 60 ? 8 : 20;
          const weight = exercise.equipment === 'Без оборудования' || exercise.measurement === 'time' ? null
            : i === 1 && seed === 18 ? 36.2873896 : Math.round((base * (i === 2 ? .5 : 1) + session * .5) * 10) / 10;
          workout.sets.push({ id: `${workoutId}/${seed}/set-${set}`, exerciseId: exercise.id,
            measurement: exercise.measurement, weightKg: weight,
            reps: exercise.measurement === 'reps' ? (p.goal === 'strength' ? 5 : p.goal === 'hypertrophy' ? 10 : 12) : null,
            seconds: exercise.measurement === 'time' ? (seed === 150 ? 300 + session * 30 : 20 + session * 2) : null,
            rpe: i === 0 ? 7 : 8, completed: true });
        }
      }
      history.push(workout);
    }
  });
  // Deliberately incomplete entry: it must never become evidence or a load baseline.
  const recent=history.filter(w=>w.clientId===clients[0].id).at(-1)!;
  recent.sets.push({ ...recent.sets[0], id: 'incomplete-not-evidence', weightKg: 999, completed: false });
  return { source: 'synthetic', trainerId: 'demo-trainer', asOf: '2026-11-25',
    catalogSource: { file: SEED_FILE, sha256: createHash('sha256').update(sql).digest('hex'), identity: 'repository-seed-not-live-verified' },
    catalog, clients, history, templates: [{ id: 'demo-full-body', name: 'Синтетический пример структуры', exerciseIds: [76, 1, 18, 129].map(exerciseId) }] };
}
