import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import type { BrowserWindow, Rectangle } from 'electron';
import { loadMainModule } from './helpers/loadMainModule';
import * as channels from '../src/shared/ipcChannels';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';

type Handler = (event: { sender: object }, ...args: unknown[]) => unknown;

test('settings IPC rejects unknown windows and malformed settings; valid saves persist and broadcast to live windows', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-ipc-'));
  try {
    const handlers = new Map<string, Handler>();
    const sender = {};
    const broadcasts: Array<{ channel: string; value: unknown }> = [];
    const liveWindow = { isDestroyed: () => false, webContents: { send: (channel: string, value: unknown) => broadcasts.push({ channel, value }) } };
    const module = await loadMainModule<typeof import('../src/main/ipc/settingsIpc')>('src/main/ipc/settingsIpc.ts', {
      app: { isPackaged: false, getPath: () => directory, getVersion: () => '0.1.1' },
      ipcMain: { on: () => undefined, handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
      BrowserWindow: { fromWebContents: (value: object) => value === sender ? liveWindow : undefined, getAllWindows: () => [liveWindow, { isDestroyed: () => true }] },
      dialog: {}, Menu: {}, nativeImage: {}, Tray: {}, powerMonitor: {}, screen: {}, systemPreferences: {}
    });
    let opened = 0;
    module.registerSettingsIpc({ getPetWindow: () => undefined, showPet: () => undefined, openSettings: () => { opened++; } });
    for (const handler of handlers.values()) assert.throws(() => handler({ sender: {} }), /Settings IPC denied/);
    const invoke = (channel: string, ...args: unknown[]) => handlers.get(channel)!({ sender }, ...args);
    for (const channel of [channels.SETTINGS_LOAD_CHANNEL, channels.OPEN_SETTINGS_CHANNEL, channels.SHOW_PET_CHANNEL,
      channels.SHOW_ABOUT_CHANNEL, channels.HIDE_PET_FOR_ONE_HOUR_CHANNEL]) {
      assert.throws(() => invoke(channel, 'unexpected'), /does not accept arguments/);
    }
    for (const value of [undefined, {}, { ...DEFAULT_APP_SETTINGS, petSize: NaN }, { ...DEFAULT_APP_SETTINGS, petId: '../../billy' }]) {
      assert.throws(() => invoke(channels.SETTINGS_SAVE_CHANNEL, value), /Invalid settings/);
    }
    assert.throws(() => invoke(channels.SETTINGS_SAVE_CHANNEL, DEFAULT_APP_SETTINGS, 'extra'), /Invalid settings/);
    const saved = { ...DEFAULT_APP_SETTINGS, petId: 'billy', theme: 'dark' };
    assert.deepEqual(invoke(channels.SETTINGS_SAVE_CHANNEL, saved), saved);
    assert.deepEqual(invoke(channels.SETTINGS_LOAD_CHANNEL), saved);
    assert.deepEqual(broadcasts, [{ channel: channels.SETTINGS_CHANGED_CHANNEL, value: saved }]);
    invoke(channels.OPEN_SETTINGS_CHANNEL);
    assert.equal(opened, 1);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('pet movement and hit testing reject other windows, oversized deltas and malformed hints', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-pet-ipc-'));
  try {
    const handlers = new Map<string, Handler>();
    const sender = {};
    let bounds: Rectangle = { x: 200, y: 100, width: 332, height: 636 };
    const pointerHints: boolean[] = [];
    const window = {
      isDestroyed: () => false, getBounds: () => bounds, isVisible: () => true,
      setPosition: (x: number, y: number) => { bounds = { ...bounds, x, y }; },
      setBounds: (value: Rectangle) => { bounds = value; },
      setIgnoreMouseEvents: (ignore: boolean) => pointerHints.push(ignore)
    };
    const module = await loadMainModule<typeof import('../src/main/ipc/petWindowIpc')>('src/main/ipc/petWindowIpc.ts', {
      app: { getPath: () => directory, getVersion: () => '0.1.1', isHidden: () => false },
      ipcMain: { on: () => undefined, handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
      BrowserWindow: { fromWebContents: (value: object) => value === sender ? window : undefined }, powerMonitor: {}, systemPreferences: {},
      screen: { getDisplayNearestPoint: () => ({ workArea: { x: 0, y: 0, width: 1440, height: 900 } }) }
    });
    module.registerPetWindowIpc(() => window as unknown as BrowserWindow);
    const move = handlers.get(channels.MOVE_PET_WINDOW_BY_CHANNEL)!;
    const interactive = handlers.get(channels.PET_POINTER_INTERACTIVE_CHANNEL)!;
    assert.throws(() => move({ sender: {} }, { deltaX: 1, deltaY: 1 }), /denied/);
    assert.throws(() => interactive({ sender: {} }, true), /denied/);
    for (const delta of [undefined, {}, { deltaX: NaN, deltaY: 0 }, { deltaX: 241, deltaY: 0 }, { deltaX: 0, deltaY: -Infinity }]) {
      assert.throws(() => move({ sender }, delta), /Invalid pet window move delta/);
    }
    move({ sender }, { deltaX: 10.3, deltaY: -10.3 });
    assert.equal(bounds.x, 210);
    assert.equal(bounds.y, 90);
    for (const hint of [undefined, 'false', 0, null]) assert.throws(() => interactive({ sender }, hint), /Invalid pointer interaction hint/);
    interactive({ sender }, false);
    interactive({ sender }, true);
    assert.deepEqual(pointerHints, ['darwin', 'win32'].includes(process.platform) ? [true, false] : []);
    assert.deepEqual(handlers.get(channels.PET_LIFECYCLE_CHANNEL)!({ sender }), { visible: true, suspended: false });
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('notification failures are contained and only the pet may request bounded text', async () => {
  const handlers = new Map<string, Handler>();
  const sender = {};
  const pet = { isDestroyed: () => false };
  let supported = true;
  let fail = false;
  const shown: unknown[] = [];
  class Notification {
    static isSupported() { return supported; }
    constructor(private options: unknown) {}
    show() { if (fail) throw new Error('Unavailable'); shown.push(this.options); }
  }
  const module = await loadMainModule<typeof import('../src/main/ipc/notificationIpc')>('src/main/ipc/notificationIpc.ts', {
    BrowserWindow: { fromWebContents: (value: object) => value === sender ? pet : undefined }, Notification,
    ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
  });
  module.registerNotificationIpc(() => pet as unknown as BrowserWindow);
  const invoke = handlers.get(channels.SHOW_NOTIFICATION_CHANNEL)!;
  const valid = { title: 'Focus complete', body: 'Time for a short break.' };
  assert.throws(() => invoke({ sender: {} }, valid), /Notification IPC denied/);
  for (const request of [null, {}, { ...valid, title: ' ' }, { ...valid, title: 'x'.repeat(81) }, { ...valid, body: 'x'.repeat(181) }]) {
    assert.deepEqual(invoke({ sender }, request), { shown: false });
  }
  assert.deepEqual(invoke({ sender }, valid, 'extra'), { shown: false });
  supported = false;
  assert.deepEqual(invoke({ sender }, valid), { shown: false });
  supported = true;
  fail = true;
  assert.deepEqual(invoke({ sender }, valid), { shown: false });
  fail = false;
  assert.deepEqual(invoke({ sender }, valid), { shown: true });
  assert.deepEqual(shown, [{ ...valid, silent: true }]);
});

test('pet commands wait for the renderer subscription and recover across reloads', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-commands-'));
  try {
    const handlers = new Map<string, Handler>();
    const commands: string[] = [];
    const contents = Object.assign(new EventEmitter(), {
      isDestroyed: () => false, send: (_channel: string, command: string) => commands.push(command)
    });
    const window = Object.assign(new EventEmitter(), { webContents: contents, isDestroyed: () => false });
    const module = await loadMainModule<typeof import('../src/main/ipc/companionIpc')>('src/main/ipc/companionIpc.ts', {
      app: { getPath: () => directory, getVersion: () => '0.1.1' },
      BrowserWindow: { fromWebContents: (sender: object) => sender === contents ? window : undefined },
      ipcMain: { on: () => undefined, handle: (channel: string, handler: Handler) => handlers.set(channel, handler) }
    });
    module.registerCompanionIpc();
    const listening = handlers.get(channels.PET_COMMAND_LISTENING_CHANNEL)!;
    const pet = window as unknown as BrowserWindow;
    module.sendPetCommand(pet, 'wave');
    module.sendPetCommand(pet, 'nap');
    assert.deepEqual(commands, []);
    listening({ sender: contents }, true);
    assert.deepEqual(commands, ['nap']);
    module.sendPetCommand(pet, 'wake');
    assert.deepEqual(commands, ['nap', 'wake']);
    contents.emit('did-start-loading');
    module.sendPetCommand(pet, 'nuzzle');
    assert.deepEqual(commands, ['nap', 'wake']);
    listening({ sender: contents }, true);
    assert.deepEqual(commands, ['nap', 'wake', 'nuzzle']);
    contents.emit('render-process-gone');
    module.sendPetCommand(pet, 'peek');
    listening({ sender: contents }, true);
    assert.deepEqual(commands, ['nap', 'wake', 'nuzzle', 'peek']);
    assert.throws(() => listening({ sender: {} }, true), /Companion IPC denied/);
    assert.throws(() => listening({ sender: contents }, 'yes'), /Invalid pet command subscription/);
    contents.emit('destroyed');
    window.emit('closed');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
