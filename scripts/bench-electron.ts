import { app, BrowserWindow, screen } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const snapshot = process.env.BILLU_BENCH_SNAPSHOT!;
const profile = process.env.BILLU_BENCH_PROFILE!;
const output = process.env.BILLU_BENCH_OUTPUT!;
mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
app.getAppPath = () => snapshot;
// Benchmarking must not access the owner's preferences or alter login items.
app.setLoginItemSettings = () => undefined;
// Synchronous loading keeps privileged scheme registration ahead of app readiness.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DEFAULT_APP_SETTINGS } = require(path.join(snapshot, 'dist/shared/settingsTypes.js'));
const settings = { ...DEFAULT_APP_SETTINGS, notificationsEnabled: false, soundEnabled: false, idleFrequency: 'off' };
for (const key of ['greetingsEnabled', 'speechEnabled', 'bedtimeEnabled', 'pettingEnabled', 'settleAfterDrag']) {
  if (key in settings) settings[key] = false;
}
if ('hoverBehavior' in settings) settings.hoverBehavior = 'off';
writeFileSync(path.join(profile, 'billu-preferences.json'), JSON.stringify({ appSettings: settings, companion: { manualNap: false }, reminders: [] }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
require(path.join(snapshot, 'dist/main/index.js'));

const pause = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
async function until(predicate: () => boolean | Promise<boolean>, label: string): Promise<void> {
  const started = Date.now();
  while (!await predicate()) {
    if (Date.now() - started > 15_000) throw new Error(`Timed out waiting for ${label}`);
    await pause(50);
  }
}

type FrameState = { mutations: number; animation: string; visibility: string; position: string; transitions: string[]; systemReducedMotion: boolean };
type Sample = { at: number; totalPercentCPU: number; processes: Array<{ type: string; cpu: number }> };
const errors: string[] = [];

async function run() {
  await app.whenReady();
  await until(() => BrowserWindow.getAllWindows().length > 0, 'pet window');
  const pet = BrowserWindow.getAllWindows()[0];
  pet.webContents.on('console-message', (event) => {
    if (event.level === 'error') errors.push(event.message);
  });
  const evaluate = <T>(script: string): Promise<T> => pet.webContents.executeJavaScript(script);
  await until(async () => !pet.webContents.isLoadingMainFrame() && await evaluate<boolean>('Boolean(document.querySelector(".billu-sprite"))'), 'sprite');
  const area = screen.getPrimaryDisplay().workArea;
  const cursor = screen.getCursorScreenPoint();
  const bounds = pet.getBounds();
  pet.setPosition(cursor.x < area.x + area.width / 2 ? area.x + area.width - bounds.width - 20 : area.x + 20, area.y + 20);
  await evaluate(`(() => {
    // Keep incidental real pointer movement from changing the measured animation.
    for (const type of ['mouseover', 'mouseenter', 'pointerover', 'pointerenter']) {
      document.addEventListener(type, event => event.stopImmediatePropagation(), true);
    }
    window.__benchMutations = 0;
    window.__benchTransitions = [];
    window.__benchObserver = new MutationObserver((records) => { window.__benchMutations += records.length; });
    window.__benchObserver.observe(document.querySelector('.billu-sprite'), { attributes: true, attributeFilter: ['style'] });
    window.__benchStateObserver = new MutationObserver(() => { window.__benchTransitions.push(document.querySelector('main').dataset.animation); });
    window.__benchStateObserver.observe(document.querySelector('main'), { attributes: true, attributeFilter: ['data-animation'] });
    document.querySelector('.pet-interaction-target').dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
  })()`);
  const frameState = () => evaluate<FrameState>(`({ mutations: window.__benchMutations, animation: document.querySelector('main').dataset.animation,
    visibility: document.visibilityState, position: document.querySelector('.billu-sprite').style.backgroundPosition,
    transitions: window.__benchTransitions, systemReducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches })`);
  const phases = [];
  for (const name of ['visible-idle', 'hidden'] as const) {
    if (name === 'hidden') pet.hide();
    console.log(`BENCH ${process.env.BILLU_BENCH_LABEL} ${name}: 5s warmup`);
    await pause(5000);
    const before = await frameState();
    if (before.animation !== 'idle') throw new Error(`Expected idle, found ${before.animation}`);
    const startedAt = Date.now();
    app.getAppMetrics();
    const samples: Sample[] = [];
    for (let index = 0; index < 10; index++) {
      await pause(1000);
      const metrics = app.getAppMetrics();
      samples.push({ at: Date.now(), totalPercentCPU: metrics.reduce((sum, metric) => sum + metric.cpu.percentCPUUsage, 0),
        processes: metrics.map((metric) => ({ type: metric.type, cpu: metric.cpu.percentCPUUsage })) });
    }
    const endedAt = Date.now();
    const after = await frameState();
    if (after.animation !== 'idle' || after.transitions.slice(before.transitions.length).some((state) => state !== 'idle')) {
      throw new Error('Animation changed during sampling; discard this run');
    }
    const cpu = samples.map((sample) => sample.totalPercentCPU).sort((a, b) => a - b);
    const phase = { name, warmupMs: 5000, startedAt, endedAt, samples,
      meanPercentCPU: cpu.reduce((sum, value) => sum + value, 0) / cpu.length,
      medianPercentCPU: (cpu[4] + cpu[5]) / 2, minPercentCPU: cpu[0], maxPercentCPU: cpu.at(-1),
      before, after, frameMutations: after.mutations - before.mutations };
    phases.push(phase);
    console.log(`BENCH ${process.env.BILLU_BENCH_LABEL} ${name}: mean CPU ${phase.meanPercentCPU.toFixed(4)}%, frame mutations ${phase.frameMutations}`);
  }
  writeFileSync(output, JSON.stringify({ label: process.env.BILLU_BENCH_LABEL, snapshot, profile,
    electron: process.versions.electron, chrome: process.versions.chrome,
    settings, display: { bounds: screen.getPrimaryDisplay().bounds, scaleFactor: screen.getPrimaryDisplay().scaleFactor }, phases, errors }, null, 2));
  if (errors.length) throw new Error(`Renderer errors: ${errors.join('; ')}`);
}
void run().then(() => app.quit()).catch((error) => { console.error(error); app.exit(1); });
