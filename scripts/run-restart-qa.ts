import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = process.cwd();
const profile = await mkdtemp(path.join(tmpdir(), 'billu-restart-qa-'));
const output = path.join(root, '.artifacts/stability-qa/restart-results.json');
const phases: unknown[] = [];
const startedAt = new Date().toISOString();
await mkdir(path.dirname(output), { recursive: true });
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

try {
  for (const [index, phase] of ['seed', 'running', 'paused'].entries()) {
    if (index > 0) await pause(phase === 'paused' ? 2100 : 1100);
    const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/run-desktop-smoke.ts', 'scripts/restart-qa.ts'], {
      cwd: root, stdio: 'inherit', env: { ...process.env, BILLU_QA_PROFILE: profile, BILLU_RESTART_PHASE: phase }
    });
    const code = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (status) => resolve(status ?? 1));
    });
    let evidence: { errors?: unknown[]; error?: string; processId?: number };
    try { evidence = JSON.parse(await readFile(path.join(profile, `qa-phase-${phase}.json`), 'utf8')); }
    catch { evidence = { error: `No result written by ${phase} process` }; }
    phases.push(evidence);
    assert.equal(code, 0, `Restart phase ${phase} exited successfully`);
    assert.equal(evidence.error, undefined);
    assert.deepEqual(evidence.errors, []);
  }
  const pids = phases.map((phase) => (phase as { processId: number }).processId);
  assert.equal(new Set(pids).size, 3, 'Each phase ran in a separate Electron main process');
  await writeFile(output, JSON.stringify({ status: 'passed', startedAt, completedAt: new Date().toISOString(), profile, phases,
    scope: 'Three complete Electron launches using compiled main/preload and production renderer bundles, one shared isolated profile. OS login-item changes are stubbed.' }, null, 2));
  console.log(`Restart QA passed across three complete processes. Evidence: ${output}`);
} catch (error) {
  await writeFile(output, JSON.stringify({ status: 'failed', startedAt, completedAt: new Date().toISOString(), profile, phases, error: String(error) }, null, 2));
  console.error(error);
  process.exitCode = 1;
}
