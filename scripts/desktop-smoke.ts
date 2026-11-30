import { app, BrowserWindow, Menu, powerMonitor } from 'electron';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { verifyBilly } from './billy-smoke';

const root = process.env.BILLU_QA_ROOT!;
const temporary = process.env.BILLU_QA_TEMP!;
const output = path.join(root, '.artifacts/desktop-smoke');
mkdirSync(output, { recursive: true });
app.setPath('userData', temporary);
app.getAppPath = () => root;
// A QA run must never change login settings or use the owner's preferences.
app.setLoginItemSettings = () => undefined;
// The compiled main is ESM; Electron's Node runtime can synchronously load it.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DEFAULT_APP_SETTINGS } = require(path.join(root, 'dist/shared/settingsTypes.js'));
writeFileSync(path.join(temporary, 'billu-preferences.json'), JSON.stringify({
  appSettings: { ...DEFAULT_APP_SETTINGS, theme: 'light', notificationsEnabled: false, greetingsEnabled: false, idleFrequency: 'off', hoverBehavior: 'off' }, companion: { manualNap: false }
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
require(path.join(root, 'dist/main/index.js'));

const pause = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
async function until(predicate: () => boolean | Promise<boolean>, label: string, timeout = 8000): Promise<void> {
  const start = Date.now();
  while (!await predicate()) {
    if (Date.now() - start > timeout) throw new Error(`Timed out: ${label}`);
    await pause(40);
  }
}
const checks: string[] = [];
function passed(label: string) { checks.push(label); console.log(`PASS ${label}`); }
async function painted(window: BrowserWindow): Promise<void> {
  window.showInactive();
  await window.webContents.executeJavaScript('Promise.race([new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))),new Promise(resolve=>setTimeout(resolve,1000))])');
}
async function capture(window: BrowserWindow, filename: string): Promise<void> {
  await painted(window);
  writeFileSync(path.join(output, filename), (await window.webContents.capturePage()).toPNG());
}

async function run() {
  await app.whenReady();
  await until(() => BrowserWindow.getAllWindows().length > 0, 'pet created');
  let pet = BrowserWindow.getAllWindows()[0];
  const errors: string[] = [];
  pet.webContents.on('console-message', (event) => {
    if (event.level === 'error') { errors.push(event.message); console.error('RENDERER', event.message); }
  });
  pet.webContents.on('render-process-gone', (_event, details) => errors.push(`Renderer exited: ${details.reason}`));
  const evaluate = <T>(script: string): Promise<T> => pet.webContents.executeJavaScript(script);
  const active = () => evaluate<string>('document.querySelector("main")?.dataset.animation');
  await until(async () => !pet.webContents.isLoadingMainFrame() && await active() === 'idle', 'pet loaded');
  await pause(300);
  assert.equal((await evaluate<{ visible: boolean }>('window.billu.getPetLifecycle()')).visible, true);
  passed('isolated pet loads with all sprite sheets available');
  const channels = await import(path.join(root, 'dist/shared/ipcChannels.js'));
  const send = (value: string) => pet.webContents.send(channels.PET_COMMAND_CHANNEL, value);
  send('pet');
  await until(async () => await active() === 'happy', 'petting reaction');
  await capture(pet, 'happy.png');
  await until(async () => await active() === 'idle', 'petting settles');
  passed('happy reaction uses supplied sheet and ends after one cycle');
  send('routine');
  await until(async () => await active() === 'wave', 'routine wave');
  await until(async () => await active() === 'happy', 'routine happy');
  await until(async () => await active() === 'idle', 'routine settled');
  passed('wave and happy routine completes without a backlog');
  send('nap');
  await until(async () => await evaluate<boolean>('document.querySelector("main")?.dataset.napping === "true"'), 'nap persisted');
  await until(async () => await active() === 'sleepy', 'nap settles');
  send('wake');
  await until(async () => await active() === 'idle', 'wake settles');
  passed('manual nap and wake restore the intended resting state');
  await evaluate('(async()=>window.billu.saveSettings({...await window.billu.loadSettings(), reducedMotion: true}))()');
  await until(async () => await evaluate<boolean>('document.querySelector("main")?.dataset.reducedMotion === "true"'), 'reduced motion applied');
  send('jump');
  await until(async () => await active() === 'jump', 'reduced motion reaction');
  await until(async () => await active() === 'idle', 'reduced motion completion');
  await evaluate('(async()=>window.billu.saveSettings({...await window.billu.loadSettings(), reducedMotion: false}))()');
  passed('reduced motion finite reactions still complete');
  const target = await evaluate<{x: number;y: number}>('(()=>{const b=document.querySelector(".pet-interaction-target").getBoundingClientRect(); return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()');
  await evaluate('window.billu.setPetPointerInteractive(true)');
  const original = pet.getBounds();
  pet.webContents.sendInputEvent({ type: 'mouseMove', ...target });
  pet.webContents.sendInputEvent({ type: 'mouseDown', ...target, button: 'left', clickCount: 1 });
  pet.webContents.sendInputEvent({ type: 'mouseMove', x: target.x + 2, y: target.y + 1, button: 'left' });
  pet.webContents.sendInputEvent({ type: 'mouseUp', x: target.x + 2, y: target.y + 1, button: 'left', clickCount: 1 });
  await pause(80);
  assert.deepEqual(pet.getBounds(), original);
  passed('real pointer jitter does not move the native window');
  await pause(2200);
  await evaluate('window.__layoutEvents=0; window.billu.onPetWindowLayoutChanged(()=>window.__layoutEvents++); true');
  await pause(1200);
  assert.equal(await evaluate('window.__layoutEvents'), 0);
  pet.setPosition(original.x - 12, original.y);
  await until(async () => await evaluate<number>('window.__layoutEvents') > 0, 'layout move event');
  passed('stationary geometry emits no polling events; movement emits updates');
  // Use the real app action: macOS may omit native hide/show events for inactive windows.
  await evaluate('window.billu.hidePetForOneHour()');
  await until(async () => !(await evaluate<{visible:boolean}>('window.billu.getPetLifecycle()')).visible, 'hide lifecycle');
  await until(async () => await evaluate<boolean>('document.querySelector("main")?.dataset.paused === "true"'), 'renderer acknowledges pause').catch(async (error) => {
    console.error('PAUSE DIAGNOSTIC', { visible: pet.isVisible(), renderer: await evaluate('({visibility:document.visibilityState, paused:document.querySelector("main")?.dataset.paused, animation:document.querySelector("main")?.dataset.animation})'), lifecycle: await evaluate('window.billu.getPetLifecycle()') });
    throw error;
  });
  await pause(80);
  const frame = await evaluate('document.querySelector(".billu-sprite").style.backgroundPosition');
  await pause(1200);
  assert.equal(await evaluate('document.querySelector(".billu-sprite").style.backgroundPosition'), frame);
  const companionMenu = Menu.getApplicationMenu()?.items.find((item) => item.label === 'Companion')?.submenu;
  const show = companionMenu?.items.find((item) => item.label === 'Show Billu');
  assert.ok(show);
  show.click(show, pet, {} as Electron.KeyboardEvent);
  await until(() => pet.isVisible(), 'show menu');
  passed('hidden sprite stops advancing and Show Billu restores the window');
  await evaluate('window.__trace=[]; window.billu.onPetCommand(c=>window.__trace.push(["command",c])); window.billu.onPetLifecycleChanged(l=>window.__trace.push(["lifecycle",l])); new MutationObserver(()=>window.__trace.push(["state",document.querySelector("main").dataset.animation])).observe(document.querySelector("main"),{attributes:true,attributeFilter:["data-animation"]}); true');
  await evaluate('window.billu.hidePetForOneHour()');
  await pause(100);
  const play = companionMenu?.items.find((item) => item.label === 'Pet Billu');
  assert.ok(play);
  play.click(play, pet, {} as Electron.KeyboardEvent);
  await until(async () => pet.isVisible() && await active() === 'nuzzle', 'Pet Billu directly from hidden').catch(async error => {
    console.error('HIDDEN TRACE', await evaluate('JSON.stringify(window.__trace)'), 'active', await active(), 'visible', pet.isVisible());
    throw error;
  });
  await until(async () => await active() === 'idle', 'hidden play settles');
  passed('Pet Billu directly from the native menu shows and reacts without losing the command');
  powerMonitor.emit('suspend');
  await until(async () => (await evaluate<{suspended:boolean}>('window.billu.getPetLifecycle()')).suspended, 'suspend lifecycle');
  powerMonitor.emit('resume');
  await until(async () => !(await evaluate<{suspended:boolean}>('window.billu.getPetLifecycle()')).suspended, 'resume lifecycle');
  passed('suspend and resume lifecycle reaches the renderer');
  pet.webContents.send(channels.TIMER_COMMAND_CHANNEL, 'startFocus');
  await until(async () => await active() === 'sleepy', 'focus rest');
  assert.equal(await evaluate('document.querySelector(".timer-bubble span")?.textContent'), 'Focus');
  pet.webContents.send(channels.TIMER_COMMAND_CHANNEL, 'skip');
  await until(async () => await active() === 'celebrate', 'focus celebration');
  pet.webContents.send(channels.TIMER_COMMAND_CHANNEL, 'stop');
  await until(async () => await active() === 'idle', 'stop resting');
  passed('focus rests quietly and completion celebrates once');
  await evaluate('window.billu.createReminder({title:"Take a little stretch",triggerAt:new Date(Date.now()+400).toISOString(),repeat:"none"})');
  await until(async () => await evaluate<boolean>('Boolean(document.querySelector(".reminder-alert"))'), 'reminder appears');
  assert.equal(await active(), 'reminder');
  await capture(pet, 'reminder.png');
  await pause(500);
  await capture(pet, 'reminder-settled.png');
  await evaluate('document.querySelector(".reminder-alert-actions button:last-child").click()');
  await until(async () => !await evaluate<boolean>('Boolean(document.querySelector(".reminder-alert"))'), 'snooze clears');
  const reminders = await evaluate<Array<{triggerAt:string;presentedAt?:string}>>('window.billu.listReminders()');
  assert.ok(Date.parse(reminders[0].triggerAt) - Date.now() > 290_000);
  assert.equal(reminders[0].presentedAt, undefined);
  passed('explicit Snooze postpones the reminder by five minutes');
  await evaluate('window.billu.openSettings()');
  await until(() => BrowserWindow.getAllWindows().length > 1, 'settings window');
  const settings = BrowserWindow.getAllWindows().find((window) => window !== pet)!;
  await until(async () => !settings.webContents.isLoadingMainFrame() && await settings.webContents.executeJavaScript('Boolean(document.querySelector(".settings-tabs"))'), 'settings UI');
  await verifyBilly({ pet, settings, until, pause, capture, passed, send });
  await settings.webContents.executeJavaScript('document.querySelector("#tab-companion").click()');
  await until(async () => await settings.webContents.executeJavaScript('document.querySelector("#tab-companion").getAttribute("aria-selected") === "true"'), 'companion tab selected');
  assert.equal(await settings.webContents.executeJavaScript('document.querySelectorAll(".settings-tabs button").length'), 5);
  await pause(400); // let the section colours finish fading in
  await capture(settings, 'settings-companion.png');
  const now = new Date();
  const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const inFiveDays = new Date(now.getFullYear() - 30, now.getMonth(), now.getDate() + 5);
  const specialDays = [
    { id: 'qa-anniversary', kind: 'anniversary', title: 'Our anniversary', date: dateKey(new Date(now.getFullYear() - 3, now.getMonth(), now.getDate())), message: '' },
    { id: 'qa-birthday', kind: 'birthday', title: 'Mia', date: dateKey(inFiveDays), message: '' }
  ];
  await settings.webContents.executeJavaScript(`(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),specialDays:${JSON.stringify(specialDays)}}))()`);
  await settings.webContents.executeJavaScript('document.querySelector("#tab-days").click()');
  await until(async () => await settings.webContents.executeJavaScript('document.querySelectorAll(".special-day-row").length') === 2, 'special days listed');
  await pause(400);
  await capture(settings, 'settings-special-days.png');
  await settings.webContents.executeJavaScript('document.querySelector(".special-day-add").scrollIntoView({ block: "end" })');
  await capture(settings, 'settings-special-days-form.png');
  await until(async () => ['celebrate', 'happy'].includes(await active()), 'special day celebration', 10_000);
  await until(async () => (await evaluate<string>('document.querySelector(".speech-bubble")?.textContent ?? ""')).includes('3 years together'), 'special day message');
  await capture(pet, 'special-day.png');
  await until(async () => (await evaluate<{ lastSpecialDayNotice?: string }>('window.billu.loadCompanionState()')).lastSpecialDayNotice === dateKey(new Date()), 'special day remembered');
  passed('special days list in settings and Billu celebrates today with the years together');
  await settings.webContents.executeJavaScript('(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),theme:"dark"}))()');
  await until(async () => await settings.webContents.executeJavaScript('document.documentElement.dataset.theme === "dark"'), 'dark theme applied');
  await pause(400);
  await capture(settings, 'settings-dark.png');
  passed('companion settings render in a compact tabbed window in light and dark themes');
  settings.close();
  await evaluate('(async()=>window.billu.saveSettings({...await window.billu.loadSettings(),greetingsEnabled:true,speechEnabled:true}))()');
  await evaluate('(async()=>window.billu.saveCompanionState({...await window.billu.loadCompanionState(),lastGreetingDate:undefined}))()');
  pet.webContents.reload();
  await until(async () => !pet.webContents.isLoadingMainFrame() && await active() === 'wave', 'daily hello after reload');
  await until(async () => Boolean(await evaluate('(async()=>(await window.billu.loadCompanionState()).lastGreetingDate)()')), 'hello persisted');
  await until(async () => await active() === 'idle', 'hello settled');
  pet.webContents.reload();
  await until(async () => !pet.webContents.isLoadingMainFrame() && await active() === 'idle', 'second launch loaded');
  await painted(pet);
  await pause(1800);
  assert.equal(await active(), 'idle');
  assert.equal(await evaluate('Boolean(document.querySelector(".speech-bubble"))'), false);
  passed('daily hello persists and does not replay on another same-day launch');
  const store = await import(path.join(root, 'dist/main/store.js'));
  const deadline = await import(path.join(root, 'dist/main/reminderDeadline.js'));
  store.setAppSettings({ ...store.getAppSettings(), greetingsEnabled: false });
  pet.destroy();
  const timestamp = new Date().toISOString();
  store.setStoredReminders([{ id: 'startup-qa', title: 'A quiet startup reminder', repeat: 'none', triggerAt: timestamp, createdAt: timestamp, updatedAt: timestamp }]);
  deadline.reconcileReminderDeadlines();
  show.click(show, undefined, {} as Electron.KeyboardEvent);
  await until(() => BrowserWindow.getAllWindows().length > 0, 'recreated pet');
  pet = BrowserWindow.getAllWindows()[0];
  await until(async () => !pet.webContents.isLoadingMainFrame() && await evaluate<boolean>('Boolean(document.querySelector(".reminder-alert"))'), 'fresh overdue presentation reaches new pet');
  pet.webContents.reload();
  await until(async () => !pet.webContents.isLoadingMainFrame() && await active() === 'idle', 'pending reminder reload');
  await pause(300);
  assert.equal(await evaluate('Boolean(document.querySelector(".reminder-alert"))'), false);
  assert.ok((await evaluate<Array<{presentedAt?:string}>>('window.billu.listReminders()'))[0].presentedAt);
  passed('fresh overdue reminders survive zero-window startup and stay pending without replay on reload');
  const playMenu = companionMenu?.items.find(item => item.label === 'Play')?.submenu;
  const wave = playMenu?.items.find(item => item.label === 'Wave');
  const spin = playMenu?.items.find(item => item.label === 'Spin');
  assert.ok(wave && spin);
  pet.destroy();
  wave.click(wave, undefined, {} as Electron.KeyboardEvent);
  spin.click(spin, undefined, {} as Electron.KeyboardEvent);
  await until(() => BrowserWindow.getAllWindows().length > 0, 'menu recreated pet');
  pet = BrowserWindow.getAllWindows()[0];
  await until(async () => !pet.webContents.isLoadingMainFrame() && await active() === 'spin', 'latest startup command');
  await until(async () => await active() === 'idle', 'startup command settles');
  passed('native Play recreates Billu and delivers only the latest queued command');
  await pause(2000);
  const samples: number[] = [];
  for (let index = 0; index < 6; index++) {
    await pause(1000);
    samples.push(app.getAppMetrics().reduce((total, metric) => total + metric.cpu.percentCPUUsage, 0));
  }
  writeFileSync(path.join(output, 'results.json'), JSON.stringify({ checks, errors, cpu: { samples, mean: samples.reduce((a,b)=>a+b,0)/samples.length, note: 'Electron process-tree CPU after warm-up on this Mac; no baseline comparison.' } }, null, 2));
  assert.deepEqual(errors, []);
  console.log(`Desktop smoke passed (${checks.length} checks). Artifacts: ${output}`);
}
void run().then(() => app.quit()).catch((error) => { console.error(error); app.exit(1); });
