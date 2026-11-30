import assert from 'node:assert/strict';
import test from 'node:test';
import { ReminderPresentations } from '../src/main/reminderPresentations.ts';
import { ReminderService } from '../src/renderer/services/reminderService.ts';
import { presentDueReminders } from '../src/shared/reminderState.ts';
import type { Reminder } from '../src/shared/reminderTypes.ts';

const now = Date.parse('2026-09-10T10:00:00Z');
const reminder: Reminder = { id: 'stretch', title: 'Stretch', triggerAt: new Date(now).toISOString(), repeat: 'none', createdAt: new Date(now - 1000).toISOString(), updatedAt: new Date(now - 1000).toISOString() };
Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true, writable: true });

test('fresh startup batch waits for the pet and can be claimed only once', () => {
  const mailbox = new ReminderPresentations();
  const { reminders, due } = presentDueReminders([reminder], now);
  mailbox.enqueue(due);
  assert.deepEqual(mailbox.take(reminders), due);
  assert.deepEqual(mailbox.take(reminders), []);
  assert.deepEqual(new ReminderPresentations().take(reminders), [], 'new app runs never replay persisted presentation markers');
});

test('queued presentation uses current text and drops completed, snoozed or deleted occurrences', () => {
  const mailbox = new ReminderPresentations();
  const { reminders, due } = presentDueReminders([reminder, { ...reminder, id: 'water' }, { ...reminder, id: 'deleted' }], now);
  mailbox.enqueue(due);
  const updated = [{ ...reminders[0], title: 'Stretch gently' }, { ...reminders[1], completedAt: new Date(now).toISOString() }];
  assert.deepEqual(mailbox.take(updated).map((item) => item.title), ['Stretch gently']);
  mailbox.enqueue(due);
  assert.deepEqual(mailbox.take([{ ...reminders[0], triggerAt: new Date(now + 300_000).toISOString(), presentedAt: undefined }]), []);
});

test('renderer subscribes then claims startup backlog without replaying due event or reload', async (t) => {
  const { reminders, due } = presentDueReminders([reminder], now);
  const mailbox = new ReminderPresentations();
  mailbox.enqueue(due);
  let signalDue: (() => void) | undefined;
  t.mock.property(globalThis, 'window', {
    billu: {
      onRemindersChanged: () => () => undefined,
      onRemindersDue: (callback: () => void) => { signalDue = callback; return () => undefined; },
      listReminders: async () => reminders,
      takePendingReminderPresentation: async () => mailbox.take(reminders)
    }
  });
  const service = new ReminderService();
  const seen: string[] = [];
  service.subscribeEvents((event) => seen.push(event.reminder.id));
  await service.initialize();
  assert.deepEqual(seen, ['stretch']);
  signalDue?.();
  await Promise.resolve();
  assert.deepEqual(seen, ['stretch']);
  service.dispose();
  await service.initialize();
  assert.deepEqual(seen, ['stretch']);
  service.dispose();
});
