import test from 'node:test';
import assert from 'node:assert/strict';
import { SettingsService } from '../src/renderer/services/settingsService';
import { DEFAULT_APP_SETTINGS, type AppSettings } from '../src/shared/settingsTypes';

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((done) => { resolve = done; });
  return { promise, resolve };
}
const flush = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };

test('newer settings broadcast wins over a delayed initial load', async () => {
  const load = deferred<AppSettings>();
  let listener: (state: AppSettings) => void = () => undefined;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { billu: {
    loadSettings: () => load.promise,
    onSettingsChanged: (callback: typeof listener) => { listener = callback; return () => undefined; }
  } } });
  const service = new SettingsService();
  const initialization = service.initialize();
  listener({ ...DEFAULT_APP_SETTINGS, greetingName: 'Newer' });
  load.resolve(DEFAULT_APP_SETTINGS);
  await initialization;
  assert.equal(service.getSnapshot().greetingName, 'Newer');
  service.dispose();
});

test('rapid changes serialize saves without rolling back optimistic preferences', async () => {
  let listener: (state: AppSettings) => void = () => undefined;
  const saves: Array<{ settings: AppSettings; reply: ReturnType<typeof deferred<AppSettings>> }> = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { billu: {
    loadSettings: async () => DEFAULT_APP_SETTINGS,
    onSettingsChanged: (callback: typeof listener) => { listener = callback; return () => undefined; },
    saveSettings: (settings: AppSettings) => {
      const reply = deferred<AppSettings>(); saves.push({ settings, reply }); return reply.promise;
    }
  } } });
  const service = new SettingsService();
  await service.initialize();
  const first = service.update({ ...DEFAULT_APP_SETTINGS, petSize: 200 });
  const second = service.update({ ...service.getSnapshot(), petSize: 320, greetingName: 'Billu’s friend' });
  await flush();
  assert.equal(saves.length, 1);
  listener(saves[0].settings);
  saves[0].reply.resolve(saves[0].settings);
  await first;
  await flush();
  assert.equal(saves.length, 2);
  assert.equal(service.getSnapshot().petSize, 320);
  saves[1].reply.resolve(saves[1].settings);
  await second;
  assert.equal(service.getSnapshot().greetingName, 'Billu’s friend');
  service.dispose();
});

test('a failed cat save restores the confirmed choice and allows a retry', async () => {
  let failSave = true;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { billu: {
    loadSettings: async () => ({ ...DEFAULT_APP_SETTINGS, petSize: 200 }),
    onSettingsChanged: () => () => undefined,
    saveSettings: async (settings: AppSettings) => {
      if (failSave) throw new Error('Disk unavailable');
      return settings;
    }
  } } });
  const service = new SettingsService();
  await service.initialize();
  await assert.rejects(service.update({ ...service.getSnapshot(), petId: 'billy' }), /Disk unavailable/);
  assert.equal(service.getSnapshot().petId, 'billu');
  assert.equal(service.getSnapshot().petSize, 200);
  failSave = false;
  await service.update({ ...service.getSnapshot(), petId: 'billy' });
  assert.equal(service.getSnapshot().petId, 'billy');
  service.dispose();
});

test('failed loading is visible and retry uses the saved cat without duplicate listeners', async () => {
  let failLoad = true;
  let activeListeners = 0;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { billu: {
    loadSettings: async () => {
      if (failLoad) throw new Error('Temporarily unavailable');
      return { ...DEFAULT_APP_SETTINGS, petId: 'billy' };
    },
    onSettingsChanged: () => { activeListeners += 1; return () => { activeListeners -= 1; }; }
  } } });
  const service = new SettingsService();
  await service.initialize();
  assert.equal(service.getLoadStatus(), 'error');
  assert.equal(activeListeners, 0);
  failLoad = false;
  const loading = service.initialize();
  assert.equal(service.getLoadStatus(), 'loading');
  await loading;
  assert.equal(service.getLoadStatus(), 'ready');
  assert.equal(service.getSnapshot().petId, 'billy');
  assert.equal(activeListeners, 1);
  service.dispose();
  assert.equal(activeListeners, 0);
});
