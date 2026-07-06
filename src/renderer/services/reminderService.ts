import type { Reminder, ReminderEvent } from '../../shared/reminderTypes';
import { listStoredReminders, updateStoredReminder } from '../store/appStore';

type ReminderListener = () => void;
type ReminderEventListener = (event: ReminderEvent) => void;

const BACKUP_POLL_INTERVAL_MS = 60_000;
const MAX_TIMEOUT_MS = 2_147_483_647;

class ReminderService {
  private alertingIds = new Set<string>();
  private backupPollTimer?: number;
  private dueTimer?: number;
  private eventListeners = new Set<ReminderEventListener>();
  private initialized?: Promise<void>;
  private listeners = new Set<ReminderListener>();
  private reminders: Reminder[] = [];
  private processingIds = new Set<string>();
  private unsubscribeReminderChanges?: () => void;

  getSnapshot(): Reminder[] {
    return this.reminders;
  }

  initialize(): Promise<void> {
    if (!this.initialized) {
      this.initialized = this.start();
    }

    return this.initialized;
  }

  subscribe(listener: ReminderListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribeEvents(listener: ReminderEventListener): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  private async start(): Promise<void> {
    await this.reloadReminders();
    await this.checkDueReminders();

    this.backupPollTimer = window.setInterval(() => {
      void this.reloadAndCheck();
    }, BACKUP_POLL_INTERVAL_MS);
    this.unsubscribeReminderChanges = window.billu.onRemindersChanged(() => {
      void this.reloadAndCheck();
    });
  }

  async dismissReminder(reminderId: string): Promise<void> {
    await this.resolveAlertingReminder(reminderId, getDismissedReminderState);
  }

  async snoozeReminder(reminderId: string, snoozeMs: number): Promise<void> {
    await this.resolveAlertingReminder(reminderId, (reminder) => getSnoozedReminderState(reminder, snoozeMs));
  }

  private async reloadAndCheck(): Promise<void> {
    await this.reloadReminders();
    await this.checkDueReminders();
  }

  private async reloadReminders(): Promise<void> {
    this.reminders = await listStoredReminders();
    this.pruneAlertingIds();
    this.emit();
    this.scheduleNextDueCheck();
  }

  private async checkDueReminders(): Promise<void> {
    const now = Date.now();
    const dueReminders = this.reminders
      .filter((reminder) => isReminderDue(reminder, now))
      .sort((a, b) => Date.parse(a.triggerAt) - Date.parse(b.triggerAt));

    for (const reminder of dueReminders) {
      await this.processDueReminder(reminder);
    }
  }

  private async processDueReminder(reminder: Reminder): Promise<void> {
    if (this.processingIds.has(reminder.id) || this.alertingIds.has(reminder.id)) {
      return;
    }

    this.processingIds.add(reminder.id);

    try {
      this.alertingIds.add(reminder.id);
      this.emitEvent({ type: 'reminderDue', reminder });
      this.scheduleNextDueCheck();
    } finally {
      this.processingIds.delete(reminder.id);
    }
  }

  private async resolveAlertingReminder(
    reminderId: string,
    getNextState: (reminder: Reminder) => Reminder
  ): Promise<void> {
    if (this.processingIds.has(reminderId)) {
      return;
    }

    const reminder = this.reminders.find((item) => item.id === reminderId);

    if (!reminder) {
      this.alertingIds.delete(reminderId);
      return;
    }

    this.processingIds.add(reminderId);
    this.alertingIds.delete(reminderId);

    try {
      const updatedReminder = await updateStoredReminder(getNextState(reminder));

      if (updatedReminder) {
        this.reminders = this.reminders.map((item) => (item.id === updatedReminder.id ? updatedReminder : item));
        this.emit();
      }
    } finally {
      this.processingIds.delete(reminderId);
      this.scheduleNextDueCheck();
    }
  }

  private scheduleNextDueCheck(): void {
    if (this.dueTimer) {
      window.clearTimeout(this.dueTimer);
      this.dueTimer = undefined;
    }

    const nextReminder = this.reminders
      .filter((reminder) => !reminder.completedAt && !this.alertingIds.has(reminder.id))
      .sort((a, b) => Date.parse(a.triggerAt) - Date.parse(b.triggerAt))[0];

    if (!nextReminder) {
      return;
    }

    const delay = Math.max(0, Math.min(Date.parse(nextReminder.triggerAt) - Date.now(), MAX_TIMEOUT_MS));
    this.dueTimer = window.setTimeout(() => {
      this.dueTimer = undefined;
      void this.reloadAndCheck();
    }, delay);
  }

  private pruneAlertingIds(): void {
    const activeIds = new Set(this.reminders.filter((reminder) => !reminder.completedAt).map((reminder) => reminder.id));

    for (const reminderId of this.alertingIds) {
      if (!activeIds.has(reminderId)) {
        this.alertingIds.delete(reminderId);
      }
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private emitEvent(event: ReminderEvent): void {
    for (const listener of this.eventListeners) {
      listener(event);
    }
  }
}

export const reminderService = new ReminderService();

function isReminderDue(reminder: Reminder, now: number): boolean {
  return !reminder.completedAt && Date.parse(reminder.triggerAt) <= now;
}

function getDismissedReminderState(reminder: Reminder): Reminder {
  const now = new Date();

  if (reminder.repeat === 'none') {
    return {
      ...reminder,
      completedAt: now.toISOString()
    };
  }

  return {
    ...reminder,
    triggerAt: getNextRepeatTrigger(reminder, now).toISOString(),
    completedAt: undefined
  };
}

function getSnoozedReminderState(reminder: Reminder, snoozeMs: number): Reminder {
  return {
    ...reminder,
    triggerAt: new Date(Date.now() + Math.max(1_000, snoozeMs)).toISOString(),
    completedAt: undefined
  };
}

function getNextRepeatTrigger(reminder: Reminder, now: Date): Date {
  const nextTrigger = new Date(reminder.triggerAt);
  const incrementDays = reminder.repeat === 'weekly' ? 7 : 1;

  while (nextTrigger.getTime() <= now.getTime()) {
    nextTrigger.setDate(nextTrigger.getDate() + incrementDays);
  }

  return nextTrigger;
}
