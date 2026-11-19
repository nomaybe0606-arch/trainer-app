import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import pg from '../output/pro-trial-runtime/node_modules/pg/lib/index.js';

// Existing M43 regression suite, including date-only quick creation, on a new
// loopback-only database. Keep the stopped fixture files for this audit.
const measurements = process.argv.includes('--measurements');
const out = resolve(measurements ? 'output/exercise-measurements-20261119/database' : 'output/client-quick-workout-20261119/database');
const bin = resolve('output/pro-trial-runtime/node_modules/@embedded-postgres/windows-x64/native/bin');
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(resolve(out, 'pg-'));
const run = (exe, args, env = {}) => new Promise((yes, no) => {
  const child = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  child.on('error', no);
  child.on('exit', code => code === 0 ? yes(output) : no(Error(output.slice(-6000))));
});
const port = await new Promise(resolve => {
  const server = createServer();
  server.listen(0, '127.0.0.1', () => { const p = server.address().port; server.close(() => resolve(p)); });
});
let started = false;
const result = { status: 'RUNNING', fixture: dir, remoteConnections: false, productionTouched: false };
try {
  await run(resolve(bin, 'initdb.exe'), ['-D', dir, '-U', 'postgres', '-A', 'trust', '--encoding=UTF8', '--locale=C']);
  await run(resolve(bin, 'pg_ctl.exe'), ['-D', dir, '-l', resolve(dir, 'server.log'), '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start']);
  started = true;
  const token = randomUUID();
  const c = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres' });
  await c.connect();
  try {
    await c.query('CREATE TABLE public.coachflow_local_test_marker(token uuid PRIMARY KEY)');
    await c.query('INSERT INTO public.coachflow_local_test_marker VALUES($1)', [token]);
  } finally { await c.end(); }
  const output = await run(process.execPath, ['scripts/check-m42-db.mjs'], { COACHFLOW_TRIAL_TEST_PORT: String(port), COACHFLOW_TRIAL_TEST_TOKEN: token, COACHFLOW_MEASUREMENT_MIGRATION: measurements ? '1' : '0' });
  writeFileSync(resolve(out, 'checks.log'), output);
  result.status = 'PASS';
  console.log(output);
} catch (error) {
  result.status = 'FAIL'; result.error = error.message; throw error;
} finally {
  if (started) await run(resolve(bin, 'pg_ctl.exe'), ['-D', dir, '-w', '-m', 'fast', 'stop']);
  result.stopped = started; result.filesPreserved = true;
  writeFileSync(resolve(out, 'result.json'), JSON.stringify(result, null, 2));
}
