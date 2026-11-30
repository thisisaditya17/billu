import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { MenuItemConstructorOptions } from 'electron';
import { loadMainModule } from './helpers/loadMainModule';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';
import type { TimerMenuStatus } from '../src/shared/timerTypes';

type Template = MenuItemConstructorOptions[];
const press = (entry: MenuItemConstructorOptions | undefined) => entry?.click?.({} as never, {} as never, {} as never);
const idle: TimerMenuStatus = { mode: 'idle', isRunning: false, canStartFocus: true, canPause: false, canResume: false, canStop: false, focusDurationSeconds: 1500 };

async function loadMenu() {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-pet-menu-'));
  const electron = { app: { getPath: () => directory, getVersion: () => '0.1.1', quit: () => undefined }, ipcMain: { on: () => undefined }, BrowserWindow: {}, Menu: {} };
  const store = await loadMainModule<typeof import('../src/main/store')>('src/main/store.ts', electron);
  const menu = await loadMainModule<typeof import('../src/main/menu/petContextMenu')>('src/main/menu/petContextMenu.ts', electron);
  const items = await loadMainModule<typeof import('../src/main/menu/menuItems')>('src/main/menu/menuItems.ts', electron);
  return { store, menu, items, cleanup: () => rmSync(directory, { recursive: true, force: true }) };
}

function options(status: TimerMenuStatus, log: string[]) {
  return {
    showPet: () => log.push('show'), sendPetCommand: (command: string) => log.push(command),
    openSettings: () => log.push('settings'), openReminders: () => log.push('reminders'),
    hidePetForOneHour: () => log.push('hide'), showAbout: () => log.push('about'),
    getTimerStatus: () => status, sendTimerCommand: (command: string) => log.push(`timer:${command}`)
  };
}

test('the pet menu is grouped under headers with tricks in one row and no stray separators', async () => {
  const { store, menu, cleanup } = await loadMenu();
  try {
    store.setAppSettings({ ...DEFAULT_APP_SETTINGS, petId: 'billy' });
    const log: string[] = [];
    const template: Template = menu.createPetMenuTemplate(options(idle, log) as never);
    assert.deepEqual(template.filter((entry) => entry.type === 'header').map((entry) => entry.label), ['Billy', 'Focus']);
    assert.notEqual(template[0].type, 'separator');
    assert.notEqual(template.at(-1)?.type, 'separator');
    assert.ok(template.every((entry, index) => entry.type !== 'separator' || template[index - 1].type !== 'separator'));
    assert.equal(template.at(-1)?.label, 'Quit Billu');
    assert.ok(!template.some((entry) => entry.label === 'Show Billy'), 'the pet is already on screen');
    assert.ok(menu.createPetMenuTemplate(options(idle, log) as never, { includeShow: true }).some((entry) => entry.label === 'Show Billy'));

    // Without SF Symbols (as here) the icon row falls back to a plain submenu of the same moves.
    const tricks = template.find((entry) => entry.label === 'Tricks')?.submenu as Template;
    tricks.forEach(press);
    assert.deepEqual(log, ['pet', 'wave', 'jump', 'spin', 'dance']);
    assert.deepEqual(tricks.map((entry) => entry.label), ['Pet Billy', 'Side-step', 'Bunny hop', 'Wiggle turn', 'Dance']);
    const more = template.find((entry) => entry.label === 'More Play')?.submenu as Template;
    assert.ok(!more.some((entry) => entry.label === 'Side-step'), 'tricks in the row are not repeated');

    assert.equal(template.find((entry) => entry.label === 'Start Focus Session')?.sublabel, '25 minutes');
    assert.ok(template.some((entry) => entry.label === 'Nap Time'));
    store.setCompanionState({ manualNap: true });
    const napping = menu.createPetMenuTemplate(options(idle, log) as never);
    assert.ok(napping.some((entry) => entry.label === 'Wake Billy') && !napping.some((entry) => entry.label === 'Nap Time'));
  } finally { cleanup(); }
});

test('the timer section shows only the controls that apply and how long is left', async () => {
  const { menu, cleanup } = await loadMenu();
  try {
    const log: string[] = [];
    const running: TimerMenuStatus = { mode: 'focus', isRunning: true, canStartFocus: false, canPause: true, canResume: false, canStop: true, session: 'focus', remainingSeconds: 1081 };
    const focusing: Template = menu.createTimerMenuTemplate(options(running, log) as never);
    assert.deepEqual(focusing.map((entry) => entry.label), ['Focusing · 19 min left', 'Pause', 'Skip to Break', 'Stop Timer']);
    focusing.slice(1).forEach(press);
    assert.deepEqual(log, ['timer:pause', 'timer:skip', 'timer:stop']);

    const paused = { ...running, mode: 'paused' as const, isRunning: false, canPause: false, canResume: true, session: 'shortBreak' as const, remainingSeconds: 30 };
    assert.deepEqual(menu.createTimerMenuTemplate(options(paused, log) as never).map((entry) => entry.label),
      ['Paused · under a minute left', 'Resume', 'Skip Break', 'Stop Timer']);
    assert.deepEqual(menu.createTimerMenuTemplate(options({ ...running, session: 'longBreak', remainingSeconds: 600 }, log) as never)[0].label, 'On a Break · 10 min left');
  } finally { cleanup(); }
});

test('tidy drops separators that lead, trail or repeat', async () => {
  const { items, cleanup } = await loadMenu();
  try {
    const sep = { type: 'separator' as const };
    assert.deepEqual(items.tidy([sep, { label: 'a' }, sep, sep, { label: 'b' }, sep, sep]).map((entry) => entry.label ?? entry.type),
      ['a', 'separator', 'b']);
  } finally { cleanup(); }
});
