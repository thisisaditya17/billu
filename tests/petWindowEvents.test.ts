import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import { loadMainModule } from './helpers/loadMainModule';
import type { PetLifecycleState } from '../src/shared/companionTypes';

test('macOS native app hide notifications cover inactive floating windows and subscriptions are cleaned up', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-visibility-'));
  try {
    let hidden = false;
    const sent: PetLifecycleState[] = [];
    const notifications = new Map<number, { event: string; callback: () => void }>();
    const powerMonitor = new EventEmitter();
    const window = Object.assign(new EventEmitter(), {
      isDestroyed: () => false, isVisible: () => true,
      webContents: Object.assign(new EventEmitter(), { isDestroyed: () => false,
        send: (_channel: string, state: PetLifecycleState) => sent.push(state) })
    });
    const module = await loadMainModule<typeof import('../src/main/windows/petWindowEvents')>('src/main/windows/petWindowEvents.ts', {
      app: { getPath: () => directory, getVersion: () => '0.1.1', isHidden: () => hidden },
      ipcMain: { on: () => undefined }, BrowserWindow: {}, screen: new EventEmitter(), powerMonitor,
      systemPreferences: {
        subscribeLocalNotification: (event: string, callback: () => void) => {
          const id = notifications.size + 1; notifications.set(id, { event, callback }); return id;
        },
        unsubscribeLocalNotification: (id: number) => notifications.delete(id)
      }
    });
    module.attachPetWindowEvents(window as unknown as BrowserWindow);
    if (process.platform === 'darwin') {
      assert.deepEqual([...notifications.values()].map((subscription) => subscription.event),
        ['NSApplicationDidHideNotification', 'NSApplicationDidUnhideNotification']);
      hidden = true;
      notifications.get(1)!.callback();
      assert.deepEqual(sent.at(-1), { visible: false, suspended: false });
      powerMonitor.emit('suspend');
      hidden = false;
      notifications.get(2)!.callback();
      assert.deepEqual(sent.at(-1), { visible: true, suspended: true });
      const beforeBlur = sent.length;
      window.emit('blur');
      assert.equal(sent.length, beforeBlur);
    } else assert.equal(notifications.size, 0);
    window.emit('closed');
    assert.equal(notifications.size, 0);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
