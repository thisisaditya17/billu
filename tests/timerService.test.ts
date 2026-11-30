import assert from 'node:assert/strict';
import test from 'node:test';
import { TimerService } from '../src/renderer/services/timerService.ts';
import { applyTimerCommand, reconcileTimer } from '../src/shared/timerState.ts';
import { DEFAULT_PERSISTED_TIMER_STATE, type PersistedTimerState, type TimerMenuStatus } from '../src/shared/timerTypes.ts';
import type { PetLifecycleState } from '../src/shared/companionTypes.ts';

Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true, writable: true });

test('display scheduler ticks once a second, deduplicates menu state and stops hidden', async (t) => {
  let now = Date.parse('2026-09-10T10:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const timeouts = new Map<number, { callback: () => void; delay: number }>();
  let nextId = 0;
  let lifecycleChanged: ((state: PetLifecycleState) => void) | undefined;
  const statuses: TimerMenuStatus[] = [];
  const state = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now);
  t.mock.property(globalThis, 'window', {
    location: { hash: '' },
    setTimeout: (callback: () => void, delay: number) => { const id = ++nextId; timeouts.set(id, { callback, delay }); return id; },
    clearTimeout: (id: number) => timeouts.delete(id),
    billu: {
      loadTimerState: async () => state,
      onTimerStateChanged: () => () => undefined,
      getPetLifecycle: async () => ({ visible: true, suspended: false }),
      onPetLifecycleChanged: (listener: typeof lifecycleChanged) => { lifecycleChanged = listener; return () => undefined; },
      updateTimerMenuStatus: async (status: TimerMenuStatus) => { statuses.push(status); }
    }
  });
  const service = new TimerService();
  await service.initialize();
  assert.equal(service.getSnapshot().remainingSeconds, 1500);
  assert.equal(timeouts.size, 1);
  const timeout = [...timeouts.values()][0];
  assert.equal(timeout.delay, 1000);
  now += 1000;
  timeout.callback();
  assert.equal(service.getSnapshot().remainingSeconds, 1499);
  assert.equal(statuses.length, 1);
  lifecycleChanged?.({ visible: false, suspended: false });
  assert.equal(timeouts.size, 0);
  now += 12_000;
  lifecycleChanged?.({ visible: true, suspended: false });
  assert.equal(service.getSnapshot().remainingSeconds, 1487);
  assert.equal(statuses.length, 1);
  service.dispose();
  assert.equal(timeouts.size, 0);
});

test('hidden completion is consumed once when shown and newer lifecycle beats initial response', async (t) => {
  const now = Date.parse('2026-09-10T10:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const started = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now - 26 * 60_000);
  let state = reconcileTimer(started, now);
  let lifecycleChanged: ((state: PetLifecycleState) => void) | undefined;
  let stateChanged: ((state: PersistedTimerState) => void) | undefined;
  let resolveLifecycle: (state: PetLifecycleState) => void = () => undefined;
  let consumed = 0;
  t.mock.property(globalThis, 'window', {
    location: { hash: '' }, setTimeout: () => 1, clearTimeout: () => undefined,
    billu: {
      loadTimerState: async () => state,
      onTimerStateChanged: (listener: typeof stateChanged) => { stateChanged = listener; return () => undefined; },
      getPetLifecycle: () => new Promise<PetLifecycleState>((resolve) => { resolveLifecycle = resolve; }),
      onPetLifecycleChanged: (listener: typeof lifecycleChanged) => { lifecycleChanged = listener; return () => undefined; },
      updateTimerMenuStatus: async () => undefined,
      consumeTimerCompletion: async () => {
        consumed += 1;
        const result = state.pendingCompletion;
        state = { ...state, pendingCompletion: undefined };
        stateChanged?.(state);
        return result;
      }
    }
  });
  const service = new TimerService();
  const completions: string[] = [];
  service.subscribeEvents((event) => completions.push(event.type));
  const ready = service.initialize();
  lifecycleChanged?.({ visible: false, suspended: false });
  resolveLifecycle({ visible: true, suspended: false });
  await ready;
  assert.equal(consumed, 0);
  lifecycleChanged?.({ visible: true, suspended: false });
  await Promise.resolve();
  assert.equal(consumed, 1);
  assert.deepEqual(completions, ['focusCompleted']);
  lifecycleChanged?.({ visible: false, suspended: false });
  lifecycleChanged?.({ visible: true, suspended: false });
  assert.equal(consumed, 1);
  service.dispose();
});

test('dispose while initial state loads prevents orphan ticker and stale snapshots', async (t) => {
  let resolveState!: (state: PersistedTimerState) => void;
  let timers = 0;
  let unsubscribed = 0;
  t.mock.property(globalThis, 'window', {
    location: { hash: '' }, setTimeout: () => { timers += 1; return 1; }, clearTimeout: () => undefined,
    billu: {
      onTimerStateChanged: () => () => { unsubscribed += 1; },
      onPetLifecycleChanged: () => () => { unsubscribed += 1; },
      getPetLifecycle: async () => ({ visible: true, suspended: false }),
      loadTimerState: () => new Promise<PersistedTimerState>((resolve) => { resolveState = resolve; }),
      updateTimerMenuStatus: async () => undefined
    }
  });
  const service = new TimerService();
  const ready = service.initialize();
  await Promise.resolve();
  service.dispose();
  resolveState(applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', Date.now()));
  await ready;
  assert.equal(timers, 0);
  assert.equal(unsubscribed, 2);
  assert.equal(service.getSnapshot().mode, 'idle');
});

test('failed timer initialization releases subscriptions and can retry successfully', async (t) => {
  let failures = 1;
  let subscriptions = 0;
  const subscribe = () => { subscriptions += 1; return () => { subscriptions -= 1; }; };
  t.mock.property(globalThis, 'window', {
    location: { hash: '' }, setTimeout: () => 1, clearTimeout: () => undefined,
    billu: {
      onTimerStateChanged: subscribe, onPetLifecycleChanged: subscribe,
      getPetLifecycle: async () => ({ visible: true, suspended: false }),
      loadTimerState: async () => { if (failures-- > 0) throw new Error('Temporary read failure'); return DEFAULT_PERSISTED_TIMER_STATE; },
      updateTimerMenuStatus: async () => undefined
    }
  });
  const service = new TimerService();
  await assert.rejects(service.initialize(), /Temporary read failure/);
  assert.equal(subscriptions, 0);
  await service.initialize();
  assert.equal(subscriptions, 2);
  service.dispose();
  assert.equal(subscriptions, 0);
});

test('a new completion arriving during acknowledgement is claimed without another lifecycle event', async (t) => {
  const now = Date.parse('2026-09-10T10:00:00Z');
  t.mock.method(Date, 'now', () => now);
  const first = reconcileTimer(applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now - 26 * 60_000), now);
  const second = applyTimerCommand({ ...first, pendingCompletion: undefined }, 'skip', now + 1000);
  let stateChanged: ((state: PersistedTimerState) => void) | undefined;
  let release!: (completion: typeof first.pendingCompletion) => void;
  let claims = 0;
  t.mock.property(globalThis, 'window', {
    location: { hash: '' }, setTimeout: () => 1, clearTimeout: () => undefined,
    billu: {
      onTimerStateChanged: (listener: typeof stateChanged) => { stateChanged = listener; return () => undefined; },
      onPetLifecycleChanged: () => () => undefined,
      getPetLifecycle: async () => ({ visible: true, suspended: false }), loadTimerState: async () => first,
      updateTimerMenuStatus: async () => undefined,
      consumeTimerCompletion: () => {
        claims += 1;
        if (claims === 1) return new Promise<typeof first.pendingCompletion>((resolve) => { release = resolve; });
        stateChanged?.({ ...second, pendingCompletion: undefined });
        return Promise.resolve(second.pendingCompletion);
      }
    }
  });
  const service = new TimerService();
  const seen: string[] = [];
  service.subscribeEvents((event) => seen.push(event.type));
  await service.initialize();
  assert.equal(claims, 1);
  stateChanged?.(second);
  release(first.pendingCompletion);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(claims, 2);
  assert.deepEqual(seen, ['focusCompleted', 'breakCompleted']);
  service.dispose();
});

test('failed timer settings save preserves the confirmed snapshot and a successful retry updates future durations', async (t) => {
  const now = Date.parse('2026-09-10T10:00:00Z');
  t.mock.method(Date, 'now', () => now);
  let state = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', now);
  let stateChanged: ((state: PersistedTimerState) => void) | undefined;
  let failSave = true;
  let attempts = 0;
  t.mock.property(globalThis, 'window', {
    location: { hash: '#settings' }, setTimeout: () => 1, clearTimeout: () => undefined,
    billu: {
      onTimerStateChanged: (listener: typeof stateChanged) => { stateChanged = listener; return () => undefined; },
      loadTimerState: async () => state,
      saveTimerState: async (next: PersistedTimerState) => {
        attempts += 1;
        if (failSave) throw new Error('Could not write timer settings');
        state = { ...state, settings: next.settings, preferences: next.preferences };
        stateChanged?.(state);
      }
    }
  });
  const service = new TimerService();
  await service.initialize();
  const confirmed = service.getSnapshot();
  const settings = { ...state.settings, focusDurationSeconds: 120, shortBreakDurationSeconds: 60 };
  await assert.rejects(service.updateSettings(settings), /Could not write timer settings/);
  assert.equal(service.getSnapshot(), confirmed, 'failed persistence must not make an unconfirmed change visible');
  assert.equal(service.getSnapshot().settings.focusDurationSeconds, 1500);
  failSave = false;
  await service.updateSettings(settings);
  assert.equal(attempts, 2);
  assert.equal(service.getSnapshot().settings.focusDurationSeconds, 120);
  assert.equal(service.getSnapshot().settings.shortBreakDurationSeconds, 60);
  assert.equal(service.getSnapshot().mode, 'focus');
  assert.equal(service.getSnapshot().totalSeconds, 1500, 'editing future settings must not restart the current focus session');
  assert.equal(service.getSnapshot().remainingSeconds, 1500);
  service.dispose();
});
