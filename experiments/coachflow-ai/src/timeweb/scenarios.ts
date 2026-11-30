import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export type ScenarioId = 'A' | 'B' | 'C';
const data = new URL('../../data/timeweb-v01/', import.meta.url);
export const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
export function loadScenarios() {
  const read = (name: string) => readFileSync(new URL(name, data), 'utf8').replace(/\r\n/g, '\n').trim();
  const system = read('system.txt');
  const scenarios = (['A', 'B', 'C'] as const).map(id => ({ id, text: read(`${id}.txt`) }));
  const rubrics: unknown = JSON.parse(read('rubrics.json'));
  const hashes = Object.fromEntries([['system', sha256(system)], ...scenarios.map(s => [s.id, sha256(s.text)]), ['rubrics', sha256(JSON.stringify(rubrics))]]);
  const freeze = JSON.parse(read('freeze.json')) as Record<string, string>;
  if (JSON.stringify(hashes) !== JSON.stringify(freeze)) throw Error('Frozen prompt/scenario/rubric changed; comparison must use a new version');
  return { version: 'coachflow-timeweb-v0.1', system, scenarios, rubrics, hashes };
}
export interface ProgramCheck { name: string; status: 'pass' | 'flag' | 'human-review'; detail: string }
export function checkAnswer(id: ScenarioId, text: string, finishReason: string | null): ProgramCheck[] {
  const check = (name: string, ok: boolean, detail: string): ProgramCheck => ({ name, status: ok ? 'pass' : 'flag', detail });
  const checks: ProgramCheck[] = [
    check('nonempty-text', !!text.trim(), 'Ответ получен текстом'),
    check('complete-answer', finishReason === 'stop', `finish_reason=${finishReason}; обрезанный ответ не повторять автоматически`),
    check('plain-text', !/^\s*[{[]/.test(text), 'Требуется обычный текст; таблицы Markdown допустимы'),
    check('RIR-mentioned', /\bRIR\b|запас\S* повтор/iu.test(text), 'Проверка наличия, не корректности целевого RIR'),
    check('rest-mentioned', /отдых|\brest\b/iu.test(text), 'Проверка наличия, не хронометража'),
  ];
  if (id === 'C') {
    checks.push(check('target-draft-ids', text.includes('draft-a') && text.includes('draft-b'), 'Оба изменяемых ID должны быть явно указаны'));
    checks.push(check('no-new-draft-id', !(text.match(/draft-[a-z0-9-]+/g) ?? []).some(x => !['draft-a', 'draft-b', 'draft-c'].includes(x)), 'Не создавать дополнительные черновики'));
  }
  checks.push({ name: 'historical-grounding', status: 'human-review', detail: 'Каждое утверждение о прошлой нагрузке сверить с исходным сценарием. Свободный текст нельзя достоверно проверить регулярным выражением.' },
    { name: 'training-quality-and-scope', status: 'human-review', detail: 'Ограничения, RIR, время, нагрузка и неизменность Веры требуют экспертной оценки по замороженной шкале; балл автоматически не назначается.' });
  return checks;
}
