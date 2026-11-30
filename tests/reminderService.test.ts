import assert from 'node:assert/strict';
import test from 'node:test';
import { ReminderService } from '../src/renderer/services/reminderService.ts';
import type { Reminder } from '../src/shared/reminderTypes.ts';

const now = Date.parse('2026-09-10T10:00:00Z');
const pending: Reminder = { id: 'stretch', title: 'Stretch', repeat: 'none', triggerAt: new Date(now).toISOString(),
  createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(), presentedAt: new Date(now).toISOString() };
Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true, writable: true });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

test('Done and Snooze report save failures, keep pending state and permit retry', async (t) => {
  let fail = true;
  let reminders = [pending];
  const saved: Reminder[] = [];
  t.mock.property(globalThis, 'window', { billu: {
    onRemindersChanged: () => () => undefined, onRemindersDue: () => () => undefined,
    takePendingReminderPresentation: async () => [], listReminders: async () => reminders,
    updateReminder: async (next: Reminder) => { if (fail) throw new Error('Save failed'); saved.push(next); reminders = [next]; return next; }
  } });
  const service = new ReminderService();
  await service.initialize();
  assert.equal(await service.dismissReminder(pending.id), false);
  assert.equal(await service.snoozeReminder(pending.id), false);
  assert.equal(service.getSnapshot()[0].presentedAt, pending.presentedAt);
  fail = false;
  assert.equal(await service.snoozeReminder(pending.id), true);
  assert.equal(service.getSnapshot()[0].presentedAt, undefined);
  assert.equal(saved.length, 1);
  assert.equal(await service.dismissReminder(pending.id), false, 'stale bubble cannot dismiss a future occurrence');
  service.dispose();
});

test('a failed refresh keeps pending reminders visible and a failed action read reports failure', async (t) => {
  let fail = false;
  let changed = () => undefined;
  t.mock.property(globalThis, 'window', { billu: {
    onRemindersChanged: (listener: typeof changed) => { changed = listener; return () => undefined; },
    onRemindersDue: () => () => undefined, takePendingReminderPresentation: async () => [],
    listReminders: async () => { if (fail) throw new Error('Read failed'); return [pending]; }
  } });
  const service = new ReminderService();
  await service.initialize();
  fail = true;
  changed();
  await Promise.resolve();
  assert.equal(service.getSnapshot()[0].id, pending.id);
  assert.equal(await service.dismissReminder(pending.id), false);
  service.dispose();
});

test('only one concurrent action may resolve the same occurrence', async (t) => {
  const save = deferred<Reminder>();
  let saveCount = 0;
  t.mock.property(globalThis, 'window', { billu: {
    onRemindersChanged: () => () => undefined, onRemindersDue: () => () => undefined,
    takePendingReminderPresentation: async () => [], listReminders: async () => [pending],
    updateReminder: () => { saveCount += 1; return save.promise; }
  } });
  const service = new ReminderService();
  await service.initialize();
  const done = service.dismissReminder(pending.id);
  assert.equal(await service.snoozeReminder(pending.id), false);
  save.resolve({ ...pending, completedAt: new Date(now).toISOString() });
  assert.equal(await done, true);
  assert.equal(saveCount, 1);
  service.dispose();
});

test('dispose during startup does not claim or emit a pending presentation', async (t) => {
  const read = deferred<Reminder[]>();
  let claims = 0;
  t.mock.property(globalThis, 'window', { billu: {
    onRemindersChanged: () => () => undefined, onRemindersDue: () => () => undefined,
    takePendingReminderPresentation: async () => { claims += 1; return [pending]; }, listReminders: () => read.promise
  } });
  const service = new ReminderService();
  const seen: string[] = [];
  service.subscribeEvents((event) => seen.push(event.reminder.id));
  const ready = service.initialize();
  service.dispose();
  read.resolve([pending]);
  await ready;
  assert.equal(claims, 0);
  assert.deepEqual(seen, []);
  assert.deepEqual(service.getSnapshot(), []);
});

test('out-of-order refresh results cannot resurrect a completed occurrence', async (t) => {
  let changed = () => undefined;
  const stale = deferred<Reminder[]>();
  let read = async () => [pending];
  t.mock.property(globalThis, 'window', { billu: {
    onRemindersChanged: (listener: typeof changed) => { changed = listener; return () => undefined; },
    onRemindersDue: () => () => undefined, takePendingReminderPresentation: async () => [], listReminders: () => read()
  } });
  const service = new ReminderService();
  await service.initialize();
  read = () => stale.promise;
  changed();
  read = async () => [{ ...pending, completedAt: new Date(now).toISOString() }];
  changed();
  await Promise.resolve();
  stale.resolve([pending]);
  await Promise.resolve();
  assert.equal(service.getSnapshot()[0].completedAt, new Date(now).toISOString());
  service.dispose();
});
