import type { Reminder } from './reminderTypes.js';

export const REMINDER_SNOOZE_MS = 5 * 60_000;

export function isReminderDue(reminder: Reminder, now: number): boolean {
  return !reminder.completedAt && !reminder.presentedAt && Date.parse(reminder.triggerAt) <= now;
}

export function dismissReminder(reminder: Reminder, now = Date.now()): Reminder {
  if (reminder.repeat === 'none') return { ...reminder, completedAt: new Date(now).toISOString() };
  const anchor = new Date(reminder.recurrenceAnchorAt ?? reminder.triggerAt);
  const incrementDays = reminder.repeat === 'weekly' ? 7 : 1;
  const today = new Date(now);
  const calendarDay = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const elapsedDays = Math.floor((calendarDay(today) - calendarDay(anchor)) / 86_400_000);
  let steps = Math.max(0, Math.floor(elapsedDays / incrementDays));
  const nextTrigger = new Date(anchor);
  nextTrigger.setDate(anchor.getDate() + steps * incrementDays);
  while (nextTrigger.getTime() <= now) {
    // Rebuild from the anchor so a missing DST hour never changes following occurrences.
    steps += 1;
    nextTrigger.setTime(anchor.getTime());
    nextTrigger.setDate(anchor.getDate() + steps * incrementDays);
  }
  return { ...reminder, recurrenceAnchorAt: anchor.toISOString(), triggerAt: nextTrigger.toISOString(), completedAt: undefined, presentedAt: undefined };
}

export function snoozeReminder(reminder: Reminder, snoozeMs = REMINDER_SNOOZE_MS, now = Date.now()): Reminder {
  const delay = Number.isFinite(snoozeMs) ? Math.max(1000, snoozeMs) : REMINDER_SNOOZE_MS;
  return { ...reminder, recurrenceAnchorAt: reminder.repeat === 'none' ? undefined : reminder.recurrenceAnchorAt ?? reminder.triggerAt,
    triggerAt: new Date(now + delay).toISOString(), completedAt: undefined, presentedAt: undefined };
}

export function presentDueReminders(reminders: Reminder[], now: number): { reminders: Reminder[]; due: Reminder[] } {
  const due: Reminder[] = [];
  const updated = reminders.map((reminder) => {
    if (!isReminderDue(reminder, now)) return reminder;
    const presented = { ...reminder, presentedAt: new Date(now).toISOString(), updatedAt: new Date(Math.max(now, Date.parse(reminder.updatedAt) + 1)).toISOString() };
    due.push(presented);
    return presented;
  });
  return { reminders: updated, due };
}
