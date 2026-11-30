import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import type { BilluApi } from '../src/shared/preloadApi';
import type { PetLifecycleState } from '../src/shared/companionTypes';
import { loadMainModule } from './helpers/loadMainModule';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const flush = async () => { for (let step = 0; step < 5; step++) await Promise.resolve(); };

async function fixture() {
  const documentEvents = new EventEmitter();
  const document = {
    hidden: false,
    addEventListener: (name: string, listener: () => void) => documentEvents.on(name, listener),
    removeEventListener: (name: string, listener: () => void) => documentEvents.removeListener(name, listener)
  };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  const requests: Array<ReturnType<typeof deferred<PetLifecycleState>>> = [];
  const ipc = Object.assign(new EventEmitter(), { invoke: (channel: string) => {
    assert.equal(channel, 'pet-window:lifecycle');
    const result = deferred<PetLifecycleState>(); requests.push(result); return result.promise;
  } });
  let api!: BilluApi;
  await loadMainModule('src/preload/index.cts', {
    ipcRenderer: ipc, contextBridge: { exposeInMainWorld: (_name: string, value: BilluApi) => { api = value; } }
  });
  return { api, ipc, documentEvents, requests,
    visibility: (hidden: boolean) => { document.hidden = hidden; documentEvents.emit('visibilitychange'); } };
}

test('page visibility pauses without a native hide event and resumes by reading native state', async () => {
  const { api, ipc, requests, visibility, documentEvents } = await fixture();
  const events: PetLifecycleState[] = [];
  const unsubscribe = api.onPetLifecycleChanged((state) => events.push(state));
  const initial = api.getPetLifecycle();
  requests[0].resolve({ visible: true, suspended: false });
  assert.deepEqual(await initial, { visible: true, suspended: false });
  visibility(true);
  assert.deepEqual(events.at(-1), { visible: false, suspended: false });
  assert.equal(requests.length, 1, 'Hiding pauses synchronously without an IPC round trip');
  ipc.emit('pet-window:lifecycle-changed', {}, { visible: true, suspended: true });
  assert.deepEqual(events.at(-1), { visible: false, suspended: true });
  visibility(false);
  assert.equal(requests.length, 2);
  requests[1].resolve({ visible: true, suspended: true });
  await flush();
  assert.deepEqual(events.at(-1), { visible: true, suspended: true }, 'Visibility never clears a native suspend');
  ipc.emit('pet-window:lifecycle-changed', {}, { visible: true, suspended: false });
  const beforeBlur = events.length;
  documentEvents.emit('blur');
  assert.equal(events.length, beforeBlur, 'An ordinary blur must not pause the visible pet');
  assert.equal(requests.length, 2, 'No idle polling is scheduled');
  unsubscribe();
});

test('native lifecycle events beat stale asynchronous initial reads', async () => {
  const { api, ipc, requests } = await fixture();
  const events: PetLifecycleState[] = [];
  const unsubscribe = api.onPetLifecycleChanged((state) => events.push(state));
  const initial = api.getPetLifecycle();
  ipc.emit('pet-window:lifecycle-changed', {}, { visible: false, suspended: true });
  requests[0].resolve({ visible: true, suspended: false });
  assert.deepEqual(await initial, { visible: false, suspended: true });
  assert.deepEqual(events, [{ visible: false, suspended: true }]);
  unsubscribe();
});

test('visibility transitions invalidate old replies and a newer read publishes the recovered state', async () => {
  const { api, requests, visibility } = await fixture();
  const events: PetLifecycleState[] = [];
  const unsubscribe = api.onPetLifecycleChanged((state) => events.push(state));
  const initial = api.getPetLifecycle();
  visibility(true);
  requests[0].resolve({ visible: true, suspended: false });
  assert.deepEqual(await initial, { visible: false, suspended: false });
  visibility(false);
  visibility(true);
  requests[1].resolve({ visible: true, suspended: false });
  await flush();
  assert.equal(events.at(-1)?.visible, false);
  visibility(false);
  const latest = api.getPetLifecycle();
  requests[3].resolve({ visible: true, suspended: true });
  await latest;
  requests[2].resolve({ visible: false, suspended: false });
  await flush();
  assert.deepEqual(events.at(-1), { visible: true, suspended: true });
  unsubscribe();
});

test('lifecycle subscriptions share listeners and remove both native and page listeners on final unsubscribe', async () => {
  const { api, ipc, documentEvents, requests, visibility } = await fixture();
  const events: PetLifecycleState[] = [];
  const first = api.onPetLifecycleChanged((state) => events.push(state));
  const second = api.onPetLifecycleChanged(() => undefined);
  assert.equal(ipc.listenerCount('pet-window:lifecycle-changed'), 1);
  assert.equal(documentEvents.listenerCount('visibilitychange'), 1);
  const pending = api.getPetLifecycle();
  first(); first();
  assert.equal(documentEvents.listenerCount('visibilitychange'), 1);
  second();
  assert.equal(ipc.listenerCount('pet-window:lifecycle-changed'), 0);
  assert.equal(documentEvents.listenerCount('visibilitychange'), 0);
  requests[0].resolve({ visible: true, suspended: false });
  await pending;
  visibility(true); visibility(false);
  assert.deepEqual(events, []);
  assert.equal(requests.length, 1);
});
