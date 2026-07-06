export type ReminderRepeat = 'none' | 'daily' | 'weekly';

export type Reminder = {
  id: string;
  title: string;
  triggerAt: string;
  repeat: ReminderRepeat;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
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
