import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMainModule } from './helpers/mainModuleHarness';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '../src/shared/settingsTypes';
import type { CompanionState } from '../src/shared/companionTypes';

type Handler = (event: { sender: object }, ...args: unknown[]) => unknown;
function fixture() {
  const handlers = new Map<string, Handler>();
  const received: Array<{ channel: string; state: unknown }> = [];
  const closing = { isDestroyed: () => false, webContents: { send: () => { throw new Error('Object has been destroyed'); } } };
  const live = { isDestroyed: () => false, webContents: { send: (channel: string, state: unknown) => received.push({ channel, state }) } };
  return {
    handlers, received,
    electron: {
      app: { isPackaged: false }, BrowserWindow: { fromWebContents: () => live, getAllWindows: () => [closing, live] },
      ipcMain: { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
      dialog: {}, Menu: {}, nativeImage: {}, Tray: {}, screen: {}, powerMonitor: {}, systemPreferences: {}
    }
  };
}

test('a closing renderer cannot reject an already committed settings save or block remaining broadcasts', async () => {
  const { handlers, received, electron } = fixture();
  let persisted = DEFAULT_APP_SETTINGS;
  const module = await loadMainModule<typeof import('../src/main/ipc/settingsIpc')>('src/main/ipc/settingsIpc.ts', {
    electron, store: { getAppSettings: () => persisted, setAppSettings: (state: AppSettings) => { persisted = state; return state; } },
    globals: { process, setImmediate, clearImmediate }
  });
  module.registerSettingsIpc({ getPetWindow: () => undefined, openSettings() {}, showPet() {} });
  const expected = { ...DEFAULT_APP_SETTINGS, petId: 'billy' as const };
  assert.deepEqual(handlers.get('settings:save')!({ sender: {} }, expected), expected);
  assert.deepEqual(persisted, expected);
  assert.deepEqual(received, [{ channel: 'settings:changed', state: expected }]);
});

test('a closing renderer cannot reject a committed nap/wake save or block the live pet update', async () => {
  const { handlers, received, electron } = fixture();
  let persisted: CompanionState = { manualNap: false };
  const module = await loadMainModule<typeof import('../src/main/ipc/companionIpc')>('src/main/ipc/companionIpc.ts', {
    electron, store: { getCompanionState: () => persisted, setCompanionState: (state: CompanionState) => { persisted = state; return state; } }
  });
  module.registerCompanionIpc();
  const expected = { manualNap: true, lastGreetingDate: '2026-10-06' };
  assert.deepEqual(handlers.get('companion:save')!({ sender: {} }, expected), expected);
  assert.deepEqual(persisted, expected);
  assert.deepEqual(received, [{ channel: 'companion:changed', state: expected }]);
});
