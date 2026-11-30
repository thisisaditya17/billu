import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMainModule } from './helpers/mainModuleHarness.ts';
import { DEFAULT_PERSISTED_TIMER_STATE, type PersistedTimerState } from '../src/shared/timerTypes.ts';
import { applyTimerCommand } from '../src/shared/timerState.ts';
import type { Reminder } from '../src/shared/reminderTypes.ts';

const epoch = Date.parse('2026-09-10T10:00:00Z');

function clock() {
  let now = epoch;
  let nextId = 0;
  const timeouts = new Map<number, { callback: () => void; delay: number }>();
  return {
    advance: (ms: number) => { now += ms; },
    now: () => now,
    timeouts,
    fire: () => {
      const [id, timeout] = [...timeouts.entries()][0];
      timeouts.delete(id);
      timeout.callback();
    },
    globals: {
      Date: class extends Date { static now() { return now; } },
      setTimeout: (callback: () => void, delay: number) => { const id = ++nextId; timeouts.set(id, { callback, delay }); return id; },
      clearTimeout: (id: number) => timeouts.delete(id)
    }
  };
}

function electron() {
  const resumes: (() => void)[] = [];
  const sent: unknown[][] = [];
  const notifications: unknown[] = [];
  return {
    resumes, sent, notifications,
    api: {
      BrowserWindow: { getAllWindows: () => [
        { isDestroyed: () => false, webContents: { send: () => { throw new Error('Renderer closed during broadcast'); } } },
        { isDestroyed: () => false, webContents: { send: (...args: unknown[]) => sent.push(args) } }
      ] },
      powerMonitor: { on: (_event: string, callback: () => void) => resumes.push(callback) },
      Notification: class {
        constructor(options: unknown) { notifications.push(options); }
        static isSupported() { return true; }
        show() { /* Recorded above. */ }
      }
    }
  };
}

test('timer disk failure retries quietly, then completes once and broadcasts past a closing window', async () => {
  const time = clock();
  const desktop = electron();
  let state = applyTimerCommand(DEFAULT_PERSISTED_TIMER_STATE, 'startFocus', epoch - 26 * 60_000);
  let failSave = true;
  const main = await loadMainModule<typeof import('../src/main/timerDeadline.ts')>('src/main/timerDeadline.ts', {
    electron: desktop.api, globals: time.globals,
    store: {
      getAppSettings: () => ({ notificationsEnabled: true }),
      getPersistedTimerState: () => state,
      setPersistedTimerState: (next: PersistedTimerState) => { if (failSave) throw new Error('Disk unavailable'); state = next; }
    }
  });
  assert.doesNotThrow(() => main.initializeTimerDeadline());
  assert.equal(state.completedFocusSessions, 0);
  assert.equal(desktop.sent.length, 0);
  assert.equal([...time.timeouts.values()][0].delay, 5000);
  failSave = false;
  time.advance(5000);
  time.fire();
  assert.equal(state.completedFocusSessions, 1);
  assert.equal(state.runtime?.deadlineMs, time.now() + 300_000);
  assert.equal(desktop.sent.length, 1);
  assert.equal(desktop.notifications.length, 1);
  assert.equal(main.consumeTimerCompletion()?.completedMode, 'focus');
  assert.equal(main.consumeTimerCompletion(), undefined);
  desktop.resumes[0]();
  assert.equal(state.completedFocusSessions, 1);
  main.executeTimerCommand('pause');
  assert.equal(time.timeouts.size, 0);
  time.advance(86_400_000);
  desktop.resumes[0]();
  assert.equal(state.runtime?.deadlineMs, undefined);
  main.executeTimerCommand('resume');
  assert.equal(time.timeouts.size, 1);
  main.executeTimerCommand('stop');
  assert.equal(time.timeouts.size, 0);
});

test('reminders save before presentation, recover from disk failure and cap long deadline sleeps', async () => {
  const time = clock();
  const desktop = electron();
  let reminders: Reminder[] = [
    { id: 'due', title: 'Due', repeat: 'none', triggerAt: new Date(epoch).toISOString(), createdAt: new Date(epoch).toISOString(), updatedAt: new Date(epoch).toISOString() },
    { id: 'future', title: 'Future', repeat: 'none', triggerAt: new Date(epoch + 90 * 86_400_000).toISOString(), createdAt: new Date(epoch).toISOString(), updatedAt: new Date(epoch).toISOString() }
  ];
  let failSave = true;
  const main = await loadMainModule<typeof import('../src/main/reminderDeadline.ts')>('src/main/reminderDeadline.ts', {
    electron: desktop.api, globals: time.globals,
    store: {
      getAppSettings: () => ({ notificationsEnabled: true }),
      getStoredReminders: () => reminders,
      setStoredReminders: (next: Reminder[]) => { if (failSave) throw new Error('Disk unavailable'); reminders = next; }
    }
  });
  assert.doesNotThrow(() => main.initializeReminderDeadline());
  assert.equal(main.takePendingReminderPresentation().length, 0);
  assert.equal(desktop.sent.length, 0);
  assert.equal([...time.timeouts.values()][0].delay, 5000);
  failSave = false;
  time.advance(5000);
  time.fire();
  assert.equal(main.takePendingReminderPresentation()[0].id, 'due');
  assert.equal(main.takePendingReminderPresentation().length, 0);
  assert.equal(reminders[0].presentedAt, new Date(time.now()).toISOString());
  assert.equal(desktop.sent.length, 2);
  assert.equal(desktop.notifications.length, 1);
  assert.equal([...time.timeouts.values()][0].delay, 2_147_483_647);
  desktop.resumes[0]();
  assert.equal(desktop.notifications.length, 1, 'resume does not replay a presented occurrence');
  time.advance(91 * 86_400_000);
  desktop.resumes[0]();
  assert.equal(main.takePendingReminderPresentation()[0].id, 'future');
  assert.equal(time.timeouts.size, 0);
});
