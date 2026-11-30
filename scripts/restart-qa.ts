import { app, BrowserWindow, screen, type Rectangle } from 'electron';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { AppSettings } from '../src/shared/settingsTypes';
import type { CompanionState } from '../src/shared/companionTypes';
import type { PersistedTimerState } from '../src/shared/timerTypes';
import type { Reminder } from '../src/shared/reminderTypes';

type Expected = { settings: AppSettings; companion: CompanionState; reminders: Reminder[]; bounds: Rectangle;
  timer: PersistedTimerState; seededAt: number; pausedAt?: number; pausedTimer?: PersistedTimerState };
const root = process.env.BILLU_QA_ROOT!;
const profile = process.env.BILLU_QA_TEMP!;
const phase = process.env.BILLU_RESTART_PHASE;
assert.ok(phase === 'seed' || phase === 'running' || phase === 'paused', 'Valid restart phase required');
const expectedPath = path.join(profile, 'qa-expected.json');
const preferencesPath = path.join(profile, 'billu-preferences.json');
const startedAt = new Date().toISOString();
const errors: string[] = [];
const checks: string[] = [];
const observations: Record<string, unknown> = {};
app.setPath('userData', profile);
app.getAppPath = () => root;
app.setLoginItemSettings = () => undefined;

if (phase === 'seed') {
  assert.equal(existsSync(expectedPath), false, 'Seed must use a fresh isolated profile');
  // Quiet defaults precede the first renderer; the actual scenario is saved via IPC below.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DEFAULT_APP_SETTINGS } = require(path.join(root, 'dist/shared/settingsTypes.js'));
  writeFileSync(preferencesPath, JSON.stringify({ appSettings: { ...DEFAULT_APP_SETTINGS,
    speechEnabled: false, greetingsEnabled: false, soundEnabled: false, notificationsEnabled: false,
    hoverBehavior: 'off', idleFrequency: 'off' }, companion: { manualNap: false }, reminders: [] }));
}
app.on('web-contents-created', (_event, contents) => {
  contents.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message); });
  contents.on('render-process-gone', (_event, details) => errors.push(`Renderer exited: ${details.reason}`));
});
app.on('child-process-gone', (_event, details) => {
  if (details.reason !== 'clean-exit' && details.reason !== 'killed') errors.push(`Child ${details.type} exited: ${details.reason}`);
});
// eslint-disable-next-line @typescript-eslint/no-require-imports
require(path.join(root, 'dist/main/index.js'));
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const evaluate = <T = unknown>(window: BrowserWindow, script: string): Promise<T> => window.webContents.executeJavaScript(script);
const passed = (label: string) => { checks.push(label); console.log(`PASS restart ${phase}: ${label}`); };
async function until(predicate: () => boolean | Promise<boolean>, label: string, timeout = 10000) {
  const start = Date.now();
  while (!await predicate()) { if (Date.now() - start > timeout) throw new Error(`Timed out: ${label}`); await pause(40); }
}
function result(error?: unknown) {
  writeFileSync(path.join(profile, `qa-phase-${phase}.json`), JSON.stringify({ phase, processId: process.pid, startedAt,
    completedAt: new Date().toISOString(), checks, errors, observations, ...(error ? { error: String(error) } : {}) }, null, 2));
}
const watchdog = setTimeout(() => { result('Restart child exceeded 30 seconds'); app.exit(1); }, 30_000);

async function run() {
  await app.whenReady();
  await until(() => BrowserWindow.getAllWindows().length > 0, 'pet window created');
  const pet = BrowserWindow.getAllWindows()[0];
  const read = <T = unknown>(script: string) => evaluate<T>(pet, script);
  await until(async () => !pet.webContents.isLoadingMainFrame() &&
    await read<boolean>('document.querySelector("main")?.dataset.paused === "false"'), 'pet initialized after process launch');
  if (phase === 'seed') {
    await read(`(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),petId:'billy',petSize:224,
      animationSpeed:1.25,theme:'dark',speechEnabled:false,greetingsEnabled:false,notificationsEnabled:false,soundEnabled:false,
      hoverBehavior:'off',idleFrequency:'off',bedtimeEnabled:false}))()`);
    await read('window.billu.saveCompanionState({manualNap:true})');
    await until(async () => await read<boolean>('document.querySelector("main").dataset.pet==="billy" && document.querySelector("main").dataset.napping==="true"'), 'Billy nap preferences rendered');
    const reminder = await read<Reminder>(`window.billu.createReminder({title:'Restart preserved daily reminder',repeat:'daily',triggerAt:new Date(Date.now()+86400000).toISOString()})`);
    await read(`(async()=>{const timer=await window.billu.loadTimerState();await window.billu.saveTimerState({...timer,
      settings:{...timer.settings,focusDurationSeconds:60},preferences:{...timer.preferences,showTimerBubble:true}});
      await window.billu.performTimerCommand('startFocus')})()`);
    const area = screen.getPrimaryDisplay().workArea;
    const size = pet.getBounds();
    pet.setPosition(Math.round(area.x + (area.width - size.width) / 2), Math.round(area.y + (area.height - size.height) / 2));
    const bounds = pet.getBounds();
    await until(() => {
      const saved = JSON.parse(readFileSync(preferencesPath, 'utf8')).petWindowBounds as Rectangle | undefined;
      return Boolean(saved && (['x', 'y', 'width', 'height'] as const).every((key) => saved[key] === bounds[key]));
    }, 'native position debounce persisted');
    const expected: Expected = { settings: await read('window.billu.loadSettings()'), companion: await read('window.billu.loadCompanionState()'),
      reminders: [reminder], bounds, timer: await read('window.billu.loadTimerState()'), seededAt: Date.now() };
    assert.equal(expected.timer.runtime?.mode, 'focus');
    assert.ok(expected.timer.runtime?.deadlineMs && expected.timer.runtime.deadlineMs > Date.now());
    writeFileSync(expectedPath, JSON.stringify(expected, null, 2));
    observations.seeded = expected;
    passed('preferences, nap, future daily reminder, native bounds and running one-minute focus persisted via the real app');
  } else {
    const expected = JSON.parse(readFileSync(expectedPath, 'utf8')) as Expected;
    const settings = await read<AppSettings>('window.billu.loadSettings()');
    const companion = await read<CompanionState>('window.billu.loadCompanionState()');
    const reminders = await read<Reminder[]>('window.billu.listReminders()');
    assert.deepEqual(settings, expected.settings);
    assert.deepEqual(companion, expected.companion);
    assert.deepEqual(reminders, expected.reminders);
    assert.deepEqual(pet.getBounds(), expected.bounds);
    await until(async () => await read<boolean>('document.querySelector("main").dataset.pet==="billy" && document.querySelector("main").dataset.napping==="true" && document.documentElement.dataset.theme==="dark"'), 'restored settings applied to renderer');
    assert.equal(await read('document.querySelector(".pet-interaction-target").getBoundingClientRect().width'), 224);
    passed('exact preferences, reminder, manual nap and native window bounds survive a complete process exit');
    const timer = await read<PersistedTimerState>('window.billu.loadTimerState()');
    assert.equal(timer.pendingCompletion, undefined);
    assert.equal(timer.completedFocusSessions, 0);
    assert.equal(await read('Boolean(document.querySelector(".timer-completion-alert") || document.querySelector(".reminder-alert"))'), false);
    observations.restored = { settings, companion, reminders, bounds: pet.getBounds(), timer };
    if (phase === 'running') {
      assert.equal(timer.runtime?.deadlineMs, expected.timer.runtime?.deadlineMs, 'Relaunch must preserve the absolute deadline');
      assert.equal(timer.runtime?.mode, 'focus');
      const secondsRemaining = Math.ceil((timer.runtime!.deadlineMs! - Date.now()) / 1000);
      assert.ok(secondsRemaining > 0 && secondsRemaining < 60, `Expected partially elapsed focus, got ${secondsRemaining}s`);
      await until(async () => await read<boolean>('document.querySelector(".timer-bubble span")?.textContent==="Focus"'), 'running timer bubble restored');
      const displayed = await read<string>('document.querySelector(".timer-bubble strong").textContent');
      const [minutes, seconds] = displayed.split(':').map(Number);
      assert.ok(Math.abs(minutes * 60 + seconds - secondsRemaining) <= 1);
      observations.secondsRemaining = secondsRemaining;
      passed('running deadline remains absolute and rendered countdown includes time spent outside the app');
      await read('window.billu.performTimerCommand("pause")');
      expected.pausedTimer = await read<PersistedTimerState>('window.billu.loadTimerState()');
      expected.pausedAt = Date.now();
      assert.equal(expected.pausedTimer.runtime?.deadlineMs, undefined);
      assert.ok(expected.pausedTimer.runtime?.remainingSeconds && expected.pausedTimer.runtime.remainingSeconds > 0);
      writeFileSync(expectedPath, JSON.stringify(expected, null, 2));
      observations.paused = expected.pausedTimer;
      passed('paused remainder is persisted before the second process exit');
    } else {
      assert.ok(expected.pausedTimer && expected.pausedAt);
      assert.ok(Date.now() - expected.pausedAt >= 2000, 'Paused restart includes actual elapsed time outside the app');
      assert.deepEqual(JSON.parse(JSON.stringify(timer)), expected.pausedTimer, 'A paused timer must remain exactly unchanged while the process is absent');
      await until(async () => await read<boolean>('document.querySelector(".timer-bubble span")?.textContent==="Paused"'), 'paused timer bubble restored');
      const beforeResume = Date.now();
      await read('window.billu.performTimerCommand("resume")');
      const resumed = await read<PersistedTimerState>('window.billu.loadTimerState()');
      assert.ok(resumed.runtime?.deadlineMs);
      assert.equal(resumed.runtime.remainingSeconds, timer.runtime?.remainingSeconds);
      const resumedDuration = resumed.runtime.deadlineMs - beforeResume;
      assert.ok(resumedDuration >= timer.runtime!.remainingSeconds * 1000 && resumedDuration <= timer.runtime!.remainingSeconds * 1000 + 1000);
      await read('window.billu.performTimerCommand("stop")');
      const stopped = await read<PersistedTimerState>('window.billu.loadTimerState()');
      assert.equal(stopped.runtime, undefined);
      assert.equal(stopped.pendingCompletion, undefined);
      assert.equal(stopped.completedFocusSessions, 0);
      await until(async () => await read<boolean>('!document.querySelector(".timer-bubble")'), 'stopped timer clears its bubble');
      assert.deepEqual(await read('window.billu.listReminders()'), expected.reminders);
      observations.resumed = resumed;
      observations.stopped = stopped;
      passed('paused remainder survives elapsed downtime; resume and stop work without replaying completion or reminders');
    }
  }
  await pause(100);
  assert.deepEqual(errors, [], 'No console errors or renderer/process crashes in this restart phase');
  result();
}
void run().then(() => { clearTimeout(watchdog); app.quit(); }).catch((error: unknown) => {
  clearTimeout(watchdog); result(error); console.error(error); app.exit(1);
});
