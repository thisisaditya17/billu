import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { MenuItemConstructorOptions } from 'electron';
import type { BilluApi } from '../src/shared/preloadApi';
import { SETTINGS_CHOOSE_CAT_CHANNEL } from '../src/shared/ipcChannels';
import { loadMainModule } from './helpers/loadMainModule';

test('Choose cat targets Look in an existing window while ordinary Settings preserves its section', async () => {
  const sent: string[] = [];
  let created = 0;
  let loading = false;
  let destroyed = false;
  class BrowserWindow extends EventEmitter {
    webContents = { isLoadingMainFrame: () => loading, send: (channel: string) => sent.push(channel) };
    constructor() { super(); created++; }
    isDestroyed() { return destroyed; }
    isMinimized() { return false; }
    show() {}
    focus() {}
    loadURL() { return Promise.resolve(); }
  }
  const module = await loadMainModule<typeof import('../src/main/windows/settingsWindow')>('src/main/windows/settingsWindow.ts', {
    BrowserWindow, app: { isPackaged: false, getAppPath: () => process.cwd() }
  });
  const first = module.openCatPickerWindow();
  assert.equal(created, 1);
  assert.deepEqual(sent, []);
  assert.equal(module.openSettingsWindow(), first);
  assert.deepEqual(sent, []);
  assert.equal(module.openCatPickerWindow(), first);
  assert.deepEqual(sent, [SETTINGS_CHOOSE_CAT_CHANNEL]);
  loading = true;
  module.openCatPickerWindow();
  assert.equal(sent.length, 1);
  destroyed = true;
  module.openCatPickerWindow();
  assert.equal(created, 2);
  assert.equal(sent.length, 1);
});

test('desktop and pet menus use the dedicated chooser callback, with a compatible Settings fallback', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-settings-navigation-'));
  try {
    let applicationMenu: MenuItemConstructorOptions[] = [];
    class Tray extends EventEmitter { setToolTip() {} destroy() {} }
    const electron = {
      app: { getPath: () => directory, getVersion: () => '0.1.1', getAppPath: () => process.cwd(), once: () => undefined },
      ipcMain: { on: () => undefined }, BrowserWindow: {}, Tray,
      nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
      Menu: { buildFromTemplate: (template: MenuItemConstructorOptions[]) => template,
        setApplicationMenu: (template: MenuItemConstructorOptions[]) => { applicationMenu = template; } }
    };
    const petMenu = await loadMainModule<typeof import('../src/main/menu/petContextMenu')>('src/main/menu/petContextMenu.ts', electron);
    const desktopMenu = await loadMainModule<typeof import('../src/main/menu/desktopMenu')>('src/main/menu/desktopMenu.ts', electron);
    let chooser = 0;
    let settings = 0;
    const options = {
      showPet: () => undefined, sendPetCommand: () => undefined,
      openSettings: () => { settings++; }, openCatPicker: () => { chooser++; },
      openReminders: () => undefined, hidePetForOneHour: () => undefined, showAbout: () => undefined,
      getTimerStatus: () => ({ mode: 'idle' as const, isRunning: false, canStartFocus: true, canPause: false, canResume: false, canStop: false }),
      sendTimerCommand: () => undefined
    };
    const click = (items: MenuItemConstructorOptions[], label: string) => items.find((item) => item.label === label)!.click?.({} as never, {} as never, {} as never);
    click(petMenu.createPetMenuTemplate(options), 'Choose Cat…');
    click(petMenu.createPetMenuTemplate(options), 'Settings…');
    desktopMenu.installDesktopMenu(options);
    const companion = applicationMenu.find((item) => item.label === 'Companion')!.submenu as MenuItemConstructorOptions[];
    click(companion, 'Choose Cat…');
    click(companion, 'Settings…');
    assert.equal(chooser, 2);
    assert.equal(settings, 2);
    click(petMenu.createPetMenuTemplate({ ...options, openCatPicker: undefined }), 'Choose Cat…');
    assert.equal(settings, 3);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('the preload chooser subscription delivers only the callback and removes its listener', async () => {
  const ipcRenderer = Object.assign(new EventEmitter(), { invoke: async () => undefined });
  let api!: BilluApi;
  await loadMainModule('src/preload/index.cts', {
    ipcRenderer, contextBridge: { exposeInMainWorld: (_name: string, value: BilluApi) => { api = value; } }
  });
  let events = 0;
  const unsubscribe = api.onChooseCat(() => { events++; });
  ipcRenderer.emit(SETTINGS_CHOOSE_CAT_CHANNEL, {});
  assert.equal(events, 1);
  unsubscribe();
  ipcRenderer.emit(SETTINGS_CHOOSE_CAT_CHANNEL, {});
  assert.equal(events, 1);
  assert.equal(ipcRenderer.listenerCount(SETTINGS_CHOOSE_CAT_CHANNEL), 0);
});
