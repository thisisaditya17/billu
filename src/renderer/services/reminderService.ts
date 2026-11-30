import type { Reminder, ReminderEvent } from '../../shared/reminderTypes';
import { dismissReminder, snoozeReminder, REMINDER_SNOOZE_MS } from '../../shared/reminderState';
import { updateStoredReminder } from '../store/appStore';

type ReminderListener = () => void;
type ReminderEventListener = (event: ReminderEvent) => void;

export class ReminderService {
  private initialized?: Promise<void>;
  private listeners = new Set<ReminderListener>();
  private eventListeners = new Set<ReminderEventListener>();
  private reminders: Reminder[] = [];
  private processingIds = new Set<string>();
  private unsubscribers: (() => void)[] = [];
  private reloadVersion = 0;
  private generation = 0;

  getSnapshot(): Reminder[] { return this.reminders; }

  initialize(): Promise<void> {
    if (!this.initialized) this.initialized = this.start();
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

  async dismissReminder(reminderId: string): Promise<boolean> {
    return this.resolveReminder(reminderId, (reminder) => dismissReminder(reminder));
  }

  async snoozeReminder(reminderId: string, snoozeMs = REMINDER_SNOOZE_MS): Promise<boolean> {
    return this.resolveReminder(reminderId, (reminder) => snoozeReminder(reminder, snoozeMs));
  }

  private async start(): Promise<void> {
    const generation = this.generation;
    this.unsubscribers = [
      window.billu.onRemindersChanged(() => { void this.reload(); }),
      window.billu.onRemindersDue(() => { void this.takePresentation(); })
    ];
    await this.reload();
    if (generation === this.generation) await this.takePresentation();
  }

  private async takePresentation(): Promise<void> {
    const generation = this.generation;
    try {
      // Atomic claim also catches fresh startup occurrences emitted before the pet window existed.
      const fresh = await window.billu.takePendingReminderPresentation();
      if (!fresh.length || generation !== this.generation) return;
      const current = await this.reload();
      if (generation !== this.generation) return;
      const reminder = current.find((item) => fresh.some((due) => due.id === item.id && due.triggerAt === item.triggerAt && due.presentedAt === item.presentedAt) && !item.completedAt);
      // One calm presentation per batch. Other simultaneous reminders remain pending in the list.
      if (reminder) for (const listener of this.eventListeners) listener({ type: 'reminderDue', reminder });
    } catch { /* Pending reminders remain available in the list if presentation IPC fails. */ }
  }

  private async reload(): Promise<Reminder[]> {
    const version = ++this.reloadVersion;
    try {
      const reminders = await window.billu.listReminders();
      if (version !== this.reloadVersion) return this.reminders;
      this.reminders = reminders;
      for (const listener of this.listeners) listener();
    } catch { /* Keep the last successful snapshot during a transient read failure. */ }
    return this.reminders;
  }

  private async resolveReminder(reminderId: string, next: (reminder: Reminder) => Reminder): Promise<boolean> {
    if (this.processingIds.has(reminderId)) return false;
    this.processingIds.add(reminderId);
    try {
      const reminder = (await window.billu.listReminders()).find((item) => item.id === reminderId);
      if (!reminder || reminder.completedAt || !reminder.presentedAt) return false;
      if (!await updateStoredReminder(next(reminder))) return false;
      await this.reload();
      return true;
    } catch {
      return false;
    } finally { this.processingIds.delete(reminderId); }
  }

  dispose(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers = [];
    this.initialized = undefined;
    this.generation += 1;
    this.reloadVersion += 1;
  }
}

export const reminderService = new ReminderService();
