import assert from 'node:assert/strict';
import test from 'node:test';
import { CompanionService } from '../src/renderer/services/companionService';
import type { CompanionState } from '../src/shared/companionTypes';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { resolve, promise };
}

test('companion retries a failed initial read without leaking listeners or overwriting saved fields', async () => {
  let failed = true;
  let listeners = 0;
  let writes = 0;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { billu: {
    onCompanionStateChanged: () => { listeners++; return () => { listeners--; }; },
    loadCompanionState: async () => {
      if (failed) throw new Error('Read unavailable');
      return { manualNap: false, lastGreetingDate: '2026-10-06', awakeUntil: 1234 };
    },
    saveCompanionState: async (state: CompanionState) => { writes++; return state; }
  } } });
  const service = new CompanionService();
  await assert.rejects(service.initialize(), /Read unavailable/);
  await assert.rejects(service.update({ manualNap: true }), /Read unavailable/);
  assert.equal(writes, 0);
  assert.equal(listeners, 0);
  failed = false;
  await service.update({ manualNap: true });
  assert.deepEqual(service.getSnapshot(), { manualNap: true, lastGreetingDate: '2026-10-06', awakeUntil: 1234 });
  assert.equal(listeners, 1);
  service.dispose();
  assert.equal(listeners, 0);
});

test('companion broadcasts win stale initial reads and queued updates preserve unrelated state', async () => {
  const load = deferred<CompanionState>();
  let changed!: (state: CompanionState) => void;
  const saved: CompanionState[] = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { billu: {
    onCompanionStateChanged: (callback: typeof changed) => { changed = callback; return () => undefined; },
    loadCompanionState: () => load.promise,
    saveCompanionState: async (state: CompanionState) => { saved.push(state); return state; }
  } } });
  const service = new CompanionService();
  const loading = service.initialize();
  changed({ manualNap: true, lastGreetingDate: '2026-10-06' });
  load.resolve({ manualNap: false });
  await loading;
  assert.equal(service.getSnapshot().manualNap, true);
  await Promise.all([service.update({ awakeUntil: 1234 }), service.update({ manualNap: false })]);
  assert.equal(saved.length, 2);
  assert.deepEqual(service.getSnapshot(), { manualNap: false, lastGreetingDate: '2026-10-06', awakeUntil: 1234 });
  service.dispose();
});
