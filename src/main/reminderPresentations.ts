import type { Reminder } from '../shared/reminderTypes.js';

/** Keeps fresh occurrences until the pet subscribes; never rebuilds from persisted pending reminders. */
export class ReminderPresentations {
  private pending = new Map<string, Reminder>();

  enqueue(reminders: Reminder[]): void {
    for (const reminder of reminders) this.pending.set(reminder.id, reminder);
  }

  take(currentReminders: Reminder[]): Reminder[] {
    const due = currentReminders.filter((reminder) => {
      const queued = this.pending.get(reminder.id);
      return queued && queued.triggerAt === reminder.triggerAt && queued.presentedAt === reminder.presentedAt
        && reminder.presentedAt && !reminder.completedAt;
    });
    this.pending.clear();
    return due;
  }
}
