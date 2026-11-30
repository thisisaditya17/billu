import { app, BrowserWindow, ipcMain, protocol } from 'electron';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Fault, StabilityContext } from './stability-context';
import { verifyReminderUi } from './stability-reminders';
import { verifySettingsUi } from './stability-settings';
import { verifyPetStability } from './stability-pet';
import { verifyMediaAndPerformance } from './stability-media-performance';
import { verifyNativeDrag } from './stability-drag';
import { verifyOverlayStability } from './stability-overlay';
import { verifyRecovery } from './stability-recovery';
import { verifyPointerStrokes } from './stability-strokes';

const root = process.env.BILLU_QA_ROOT!;
const packagedResources = process.env.BILLU_QA_PACKAGED_RESOURCES;
const runtimeRoot = packagedResources ? path.join(packagedResources, 'app.asar') : root;
const profile = process.env.BILLU_QA_TEMP!;
const output = path.join(root, '.artifacts/stability-qa');
mkdirSync(output, { recursive: true });
app.setPath('userData', profile);
app.getAppPath = () => runtimeRoot;
if (packagedResources) {
  Object.defineProperty(app, 'isPackaged', { value: true });
  Object.defineProperty(process, 'resourcesPath', { value: packagedResources });
}
app.setLoginItemSettings = () => undefined;
const faults = new Map<string, Fault>();
const counts = new Map<string, number>();
const assetFailures = new Map<string, number>();
const assetCounts = new Map<string, number>();
const expectedAssetErrors: string[] = [];
const originalProtocol = protocol.handle.bind(protocol);
protocol.handle = (scheme, listener) => originalProtocol(scheme, async (request) => {
  for (const [pattern, failures] of assetFailures) if (request.url.includes(pattern)) {
    assetCounts.set(pattern, (assetCounts.get(pattern) ?? 0) + 1);
    if (failures > 0) {
      assetFailures.set(pattern, failures - 1);
      return new Response('Injected temporary asset failure', { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  }
  return listener(request);
});
const originalHandle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, listener) => originalHandle(channel, async (event, ...args) => {
  const key = `${channel}:${event.sender.id}`;
  counts.set(key, (counts.get(key) ?? 0) + 1);
  counts.set(channel, (counts.get(channel) ?? 0) + 1);
  const fault = faults.get(key) ?? faults.get(channel);
  if (fault?.delayMs) await new Promise((resolve) => setTimeout(resolve, fault.delayMs));
  if (fault?.failures) { fault.failures--; throw new Error(`Injected QA failure: ${channel}`); }
  return listener(event, ...args);
});
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DEFAULT_APP_SETTINGS } = require(path.join(runtimeRoot, 'dist/shared/settingsTypes.js'));
writeFileSync(path.join(profile, 'billu-preferences.json'), JSON.stringify({
  appSettings: { ...DEFAULT_APP_SETTINGS, theme: 'light', greetingsEnabled: false, speechEnabled: false,
    hoverBehavior: 'off', idleFrequency: 'off', notificationsEnabled: false, soundEnabled: false },
  companion: { manualNap: false }, reminders: []
}));
const errors: string[] = [];
let scriptedKeyboard = false;
app.on('web-contents-created', (_event, contents) => {
  // Keep physical typing in temporary QA windows from changing fixtures between assertions.
  contents.on('before-input-event', (event) => { if (!scriptedKeyboard) event.preventDefault(); });
  contents.on('console-message', (event) => {
    if (event.level !== 'error') return;
    if (/Failed to load resource/.test(event.message) && [...assetFailures.keys()].some((pattern) => event.sourceId?.includes(pattern))) expectedAssetErrors.push(event.message);
    else errors.push(event.message);
  });
  contents.on('render-process-gone', (_event, details) => errors.push(`Renderer exited: ${details.reason}`));
});
// eslint-disable-next-line @typescript-eslint/no-require-imports
require(path.join(runtimeRoot, 'dist/main/index.js'));

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const evaluate = <T = unknown>(window: BrowserWindow, script: string): Promise<T> => window.webContents.executeJavaScript(script);
async function until(predicate: () => boolean | Promise<boolean>, label: string, timeout = 10000) {
  const start = Date.now();
  while (!await predicate()) { if (Date.now() - start > timeout) throw new Error(`Timed out: ${label}`); await pause(40); }
}
const checks: string[] = [];
const passed = (label: string) => { checks.push(label); console.log(`PASS ${label}`); };
async function capture(window: BrowserWindow, name: string) {
  window.showInactive();
  await evaluate(window, 'Promise.race([new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))),new Promise(r=>setTimeout(r,1000))])');
  writeFileSync(path.join(output, `${name}.png`), (await window.webContents.capturePage()).toPNG());
}

async function run() {
  await app.whenReady();
  await until(() => BrowserWindow.getAllWindows().length > 0, 'pet created');
  const pet = BrowserWindow.getAllWindows()[0];
  await until(async () => !pet.webContents.isLoadingMainFrame() &&
    await evaluate<boolean>(pet, 'document.querySelector("main")?.dataset.paused === "false"'), 'pet initialized');
  await evaluate(pet, 'window.billu.openSettings()');
  await until(() => BrowserWindow.getAllWindows().some((window) => window !== pet), 'settings created');
  const settings = BrowserWindow.getAllWindows().find((window) => window !== pet)!;
  await until(async () => !settings.webContents.isLoadingMainFrame() &&
    await evaluate<boolean>(settings, 'Boolean(document.querySelector(".cat-picker:not(:disabled)"))'), 'settings ready');
  const context: StabilityContext = {
    root, profile, pet, settings, evaluate, pause, until, passed, capture,
    inject: (channel, fault, sender) => faults.set(sender ? `${channel}:${sender.webContents.id}` : channel, fault),
    count: (channel, sender) => counts.get(sender ? `${channel}:${sender.webContents.id}` : channel) ?? 0,
    failAsset: (pattern, failures) => assetFailures.set(pattern, failures),
    assetCount: (pattern) => assetCounts.get(pattern) ?? 0,
    key: async (window, keyCode, modifiers = []) => {
      scriptedKeyboard = true;
      try {
        window.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
        window.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
        await pause(40);
      } finally { scriptedKeyboard = false; }
    }
  };
  const phases = new Set((process.env.BILLU_STABILITY_PHASES ?? 'settings,reminders,pet,overlays,recovery,media').split(','));
  if (phases.has('settings')) await verifySettingsUi(context);
  if (phases.has('reminders')) await verifyReminderUi(context);
  if (phases.has('drag')) {
    if (phases.has('strokes')) {
      await evaluate(pet, `(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),petId:'billy'}))()`);
      await until(async () => await evaluate<boolean>(pet, 'document.querySelector("main")?.dataset.pet==="billy"'), 'Billy before drag/stroke reproduction');
    }
    await verifyNativeDrag(context);
  }
  if (phases.has('strokes')) await verifyPointerStrokes(context);
  if (phases.has('pet')) await verifyPetStability(context);
  if (phases.has('overlays')) await verifyOverlayStability(context);
  if (phases.has('recovery')) await verifyRecovery(context);
  if (phases.has('media')) await verifyMediaAndPerformance(context);
  assert.deepEqual(errors, [], 'No renderer errors or crashes');
  const filename = (packagedResources ? 'packaged-' : '') + (process.env.BILLU_STABILITY_PHASES ? `partial-${[...phases].join('-')}.json` : 'results.json');
  writeFileSync(path.join(output, filename), JSON.stringify({ checks, errors, expectedAssetErrors, profile, runtimeRoot,
    mode: packagedResources ? 'Packaged ASAR and resources under installed Electron with file:// renderer; no installed app launch.' : 'Compiled app with local HTTP production renderer',
    testedAt: new Date().toISOString() }, null, 2));
  console.log(`Stability QA passed (${checks.length} checks). ${output}`);
}
void run().then(() => app.quit()).catch((error) => {
  writeFileSync(path.join(output, 'failure.json'), JSON.stringify({ checks, errors, error: String(error), profile }, null, 2));
  console.error(error); app.exit(1);
});
