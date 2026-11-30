import assert from 'node:assert/strict';
import test from 'node:test';
import { dismissReminder, isReminderDue, presentDueReminders, snoozeReminder } from '../src/shared/reminderState.ts';
import type { Reminder } from '../src/shared/reminderTypes.ts';

const now = Date.parse('2026-09-10T10:00:00Z');
const reminder: Reminder = { id: 'stretch', title: 'Stretch', triggerAt: new Date(now).toISOString(), repeat: 'none', createdAt: new Date(now - 1000).toISOString(), updatedAt: new Date(now - 1000).toISOString() };

test('presentation persists pending reminder without completing it or replaying on reload', () => {
  const result = presentDueReminders([reminder], now);
  assert.equal(result.due.length, 1);
  assert.equal(result.reminders[0].completedAt, undefined);
  assert.equal(result.reminders[0].presentedAt, new Date(now).toISOString());
  assert.equal(isReminderDue(JSON.parse(JSON.stringify(result.reminders[0])), now + 86_400_000), false);
  assert.equal(presentDueReminders(result.reminders, now + 86_400_000).due.length, 0);
});

test('explicit snooze clears presentation and alerts once five minutes later', () => {
  const presented = presentDueReminders([reminder], now).reminders[0];
  const snoozed = snoozeReminder(presented, undefined, now + 1000);
  assert.equal(snoozed.presentedAt, undefined);
  assert.equal(isReminderDue(snoozed, now + 300_999), false);
  assert.equal(isReminderDue(snoozed, now + 301_000), true);
});

test('Done completes once-only reminders; recurring reminders advance past missed occurrences', () => {
  assert.equal(dismissReminder(reminder, now).completedAt, new Date(now).toISOString());
  const weekly = { ...reminder, repeat: 'weekly' as const, presentedAt: new Date(now).toISOString() };
  const next = dismissReminder(weekly, now + 20 * 86_400_000);
  assert.equal(Date.parse(next.triggerAt), now + 21 * 86_400_000);
  assert.equal(next.completedAt, undefined);
  assert.equal(next.presentedAt, undefined);
});

test('simultaneous and overdue reminders are claimed together without replay bursts', () => {
  const result = presentDueReminders([reminder, { ...reminder, id: 'water' }, { ...reminder, id: 'later', triggerAt: new Date(now + 60_000).toISOString() }], now);
  assert.deepEqual(result.due.map((item) => item.id), ['stretch', 'water']);
  const recovered = presentDueReminders(JSON.parse(JSON.stringify(result.reminders)), now + 86_400_000);
  assert.deepEqual(recovered.due.map((item) => item.id), ['later']);
});

test('snoozing a recurring reminder preserves its original daily time and weekly weekday', () => {
  for (const repeat of ['daily', 'weekly'] as const) {
    const original = { ...reminder, repeat };
    const snoozed = snoozeReminder(original, undefined, now + 2 * 86_400_000);
    const dismissed = dismissReminder(snoozed, now + 2 * 86_400_000 + 301_000);
    assert.equal(dismissed.recurrenceAnchorAt, reminder.triggerAt);
    assert.equal(Date.parse(dismissed.triggerAt), now + (repeat === 'daily' ? 3 : 7) * 86_400_000);
  }
});

test('daily recurrence restores its original wall time after the spring DST gap and skips missed days', () => {
  const previousZone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    const original = { ...reminder, repeat: 'daily' as const, triggerAt: new Date(2026, 2, 7, 2, 30).toISOString() };
    const duringGap = dismissReminder(original, new Date(2026, 2, 7, 2, 31).getTime());
    assert.equal(new Date(duringGap.triggerAt).getHours(), 3, 'missing hour advances only that occurrence');
    const afterGap = dismissReminder(duringGap, new Date(2026, 2, 8, 3, 31).getTime());
    assert.equal(new Date(afterGap.triggerAt).getHours(), 2);
    assert.equal(new Date(afterGap.triggerAt).getDate(), 9);
    const recovered = dismissReminder(original, new Date(2026, 2, 12, 12).getTime());
    assert.equal(new Date(recovered.triggerAt).getHours(), 2);
    assert.equal(new Date(recovered.triggerAt).getDate(), 13);
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
});

test('weekly recurrence preserves local hour across the autumn DST boundary', () => {
  const previousZone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    const original = { ...reminder, repeat: 'weekly' as const, triggerAt: new Date(2026, 9, 25, 9).toISOString() };
    const next = dismissReminder(original, Date.parse(original.triggerAt));
    assert.equal(new Date(next.triggerAt).getHours(), 9);
    assert.equal(new Date(next.triggerAt).getDay(), 0);
    assert.equal(Date.parse(next.triggerAt) - Date.parse(original.triggerAt), 7 * 86_400_000 + 3_600_000);
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
});

test('presentation changes the revision even if the clock is unchanged or moves backwards', () => {
  const sameTime = { ...reminder, updatedAt: new Date(now + 1000).toISOString() };
  const next = presentDueReminders([sameTime], now).reminders[0];
  assert.equal(Date.parse(next.updatedAt), now + 1001);
});

test('very old recurring dates skip directly to a future calendar occurrence', () => {
  const next = dismissReminder({ ...reminder, repeat: 'weekly', triggerAt: '1900-01-01T10:00:00.000Z' }, now);
  assert.ok(Date.parse(next.triggerAt) > now);
  assert.ok(Date.parse(next.triggerAt) <= now + 7 * 86_400_000);
});

test('non-finite snooze durations recover to the standard five minutes', () => {
  for (const delay of [NaN, Infinity, -Infinity]) assert.equal(Date.parse(snoozeReminder(reminder, delay, now).triggerAt), now + 300_000);
});
