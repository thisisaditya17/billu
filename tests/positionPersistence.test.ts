import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import type { Rectangle } from 'electron';
import { loadMainModule } from './helpers/mainModuleHarness';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';

test('failed position writes do not escape the debounce callback and the next move retries', async () => {
  let pending: (() => void) | undefined;
  let unavailable = true;
  const saved: Rectangle[] = [];
  class BrowserWindow extends EventEmitter {
    bounds: Rectangle;
    webContents = Object.assign(new EventEmitter(), { send() {}, isDestroyed: () => false });
    constructor(bounds: Rectangle) { super(); this.bounds = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height }; }
    getBounds() { return this.bounds; }
    setBounds(bounds: Rectangle) { this.bounds = bounds; }
    isDestroyed() { return false; }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    loadURL() { return Promise.resolve(); }
  }
  const workArea = { x: 0, y: 0, width: 1440, height: 900 };
  const module = await loadMainModule<typeof import('../src/main/windows/petWindow')>('src/main/windows/petWindow.ts', {
    electron: {
      app: { isPackaged: false, getAppPath: () => process.cwd(), isHidden: () => false }, BrowserWindow, Menu: {},
      screen: Object.assign(new EventEmitter(), { getPrimaryDisplay: () => ({ workArea }), getAllDisplays: () => [{ workArea }], getDisplayNearestPoint: () => ({ workArea }) }),
      powerMonitor: new EventEmitter(), systemPreferences: { subscribeLocalNotification: () => 1, unsubscribeLocalNotification() {} }
    },
    store: {
      getAppSettings: () => DEFAULT_APP_SETTINGS, getPetWindowBounds: () => undefined,
      setPetWindowBounds: (bounds: Rectangle) => { if (unavailable) throw new Error('Read-only preferences'); saved.push(bounds); }
    },
    globals: { process, setImmediate, clearImmediate, setTimeout: (callback: () => void) => { pending = callback; return 1; }, clearTimeout: () => { pending = undefined; } }
  });
  const window = module.createPetWindow({} as never);
  const flush = () => { const callback = pending; pending = undefined; callback?.(); };
  window.emit('moved');
  assert.doesNotThrow(flush);
  assert.equal(saved.length, 0);
  unavailable = false;
  window.setBounds({ ...window.getBounds(), x: 250, y: 200 });
  window.emit('moved');
  flush();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].x, 250);
  window.emit('moved');
  window.emit('closed');
  assert.equal(pending, undefined);
});
