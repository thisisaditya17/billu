export type ReminderRepeat = 'none' | 'daily' | 'weekly';

export type Reminder = {
  id: string;
  title: string;
  triggerAt: string;
  repeat: ReminderRepeat;
  /** Original local calendar time, retained when a recurring occurrence is snoozed. */
  recurrenceAnchorAt?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  /** Persisted before an occurrence is presented; expiry never clears this. */
  presentedAt?: string;
};

export type CreateReminderInput = {
  title: string;
  triggerAt: string;
  repeat: ReminderRepeat;
};

export type ReminderEvent = {
  type: 'reminderDue';
  reminder: Reminder;
};

export const REMINDER_REPEAT_OPTIONS: ReminderRepeat[] = ['none', 'daily', 'weekly'];
