import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createHash } from 'node:crypto';

// Integer micro-rubles, always round UP. Reservations remain spent until manual billing reconciliation.
export function micros(rub: number): number {
  if (!Number.isFinite(rub) || rub < 0 || !Number.isSafeInteger(Math.ceil(rub * 1e6))) throw Error('Invalid money');
  return Math.ceil(rub * 1e6);
}
export function maximumCost(input: number, output: number, inputRate: number, outputRate: number): number {
  if (![input, output].every(x => Number.isSafeInteger(x) && x > 0) || ![inputRate, outputRate].every(x => Number.isFinite(x) && x > 0)) throw Error('Unknown cost bound');
  return Math.ceil(input * inputRate + output * outputRate); // tokens * RUB/million = micro-RUB
}
interface Entry { id: string; reservedMicros: number; status: 'reserved' | 'completed' | 'uncertain'; at: string }
interface Ledger { version: 1; stage: 'primary'; ceilingMicros: number; entries: Entry[] }
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
export const MAX_EXPERIMENT_BUDGET_RUB = 30;
export class PersistentBudget {
  readonly file: string; readonly ceiling: number; readonly authorizedMaximum:number;
  constructor(file: string, rub = 18, authorizedMaximum=MAX_EXPERIMENT_BUDGET_RUB) {
    if (![MAX_EXPERIMENT_BUDGET_RUB,50,100].includes(authorizedMaximum)||!(rub > 0 && rub <= authorizedMaximum)) throw Error('Only primary budget up to '+authorizedMaximum+' RUB is available');
    this.authorizedMaximum=authorizedMaximum;
    this.file = file; this.ceiling = micros(rub);
  }
  private async locked<T>(action: () => Promise<T>): Promise<T> {
    await mkdir(dirname(this.file), { recursive: true });
    const lock = await open(this.file + '.lock', 'wx').catch(() => { throw Error('Budget locked: another run or interrupted process; inspect manually'); });
    try { return await action(); } finally { await lock.close(); await unlink(this.file + '.lock'); }
  }
  private async load(): Promise<Ledger> {
    const envelope = JSON.parse(await readFile(this.file, 'utf8')) as { data: Ledger; sha256: string };
    const d = envelope.data;
    if (digest(JSON.stringify(d)) !== envelope.sha256 || d.version !== 1 || d.stage !== 'primary'
      || !Number.isSafeInteger(d.ceilingMicros) || d.ceilingMicros <= 0 || d.ceilingMicros > this.authorizedMaximum * 1e6 || !Array.isArray(d.entries)
      || d.entries.some(e => typeof e.id !== 'string' || !Number.isSafeInteger(e.reservedMicros) || e.reservedMicros <= 0 || !['reserved', 'completed', 'uncertain'].includes(e.status))
      || new Set(d.entries.map(e => e.id)).size !== d.entries.length) throw Error('Budget ledger corrupt; no requests allowed');
    return d;
  }
  private async save(data: Ledger): Promise<void> {
    const temp = this.file + '.tmp';
    await writeFile(temp, JSON.stringify({ data, sha256: digest(JSON.stringify(data)) }, null, 2), { mode: 0o600 });
    await rename(temp, this.file);
  }
  async initialize(): Promise<void> {
    await this.locked(async () => {
      try { await this.load(); }
      catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        await this.save({ version: 1, stage: 'primary', ceilingMicros: this.ceiling, entries: [] });
      }
    });
  }
  async snapshot() {
    return this.locked(async () => { const d = await this.load(); return { ...d, usedMicros: d.entries.reduce((n, e) => n + e.reservedMicros, 0) }; });
  }
  async reserve(id: string, reservedMicros: number): Promise<void> {
    if (!Number.isSafeInteger(reservedMicros) || reservedMicros <= 0) throw Error('Invalid reservation');
    await this.locked(async () => {
      const d = await this.load();
      if (d.entries.some(e => e.id === id)) throw Error('Request already reserved; automatic replay forbidden');
      const used = d.entries.reduce((n, e) => n + e.reservedMicros, 0);
      if (used + reservedMicros > Math.min(d.ceilingMicros, this.ceiling)) throw Error('Primary budget exhausted: stopped before request');
      d.entries.push({ id, reservedMicros, status: 'reserved', at: new Date().toISOString() });
      await this.save(d);
    });
  }
  async mark(id: string, status: 'completed' | 'uncertain'): Promise<void> {
    await this.locked(async () => { const d = await this.load(); const e = d.entries.find(x => x.id === id);
      if (!e) throw Error('Unknown reservation'); e.status = status; await this.save(d); });
  }
}
