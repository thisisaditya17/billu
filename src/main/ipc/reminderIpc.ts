import { BrowserWindow, ipcMain } from 'electron';
import crypto from 'node:crypto';
import {
  OPEN_REMINDERS_CHANNEL,
  REMINDERS_CHANGED_CHANNEL,
  REMINDERS_CREATE_CHANNEL,
  REMINDERS_LIST_CHANNEL,
  REMINDERS_UPDATE_CHANNEL,
  REMINDERS_TAKE_PRESENTATION_CHANNEL
} from '../../shared/ipcChannels.js';
import type { CreateReminderInput, Reminder, ReminderRepeat } from '../../shared/reminderTypes.js';
import { getStoredReminders, setStoredReminders } from '../store.js';
import { initializeReminderDeadline, scheduleReminderDeadline, takePendingReminderPresentation } from '../reminderDeadline.js';

export function registerReminderIpc(openReminders: () => void, getPetWindow: () => BrowserWindow | undefined): void {
  initializeReminderDeadline();
  ipcMain.handle(REMINDERS_TAKE_PRESENTATION_CHANNEL, (event, ...args: unknown[]) => {
    const petWindow = getPetWindow();
    if (args.length || !petWindow || petWindow.isDestroyed() || BrowserWindow.fromWebContents(event.sender) !== petWindow) {
      throw new Error('Reminder presentation IPC denied');
    }
    return takePendingReminderPresentation();
  });
  ipcMain.handle(OPEN_REMINDERS_CHANNEL, (event, ...args: unknown[]) => {
    validateAppSender(event.sender);
    if (args.length > 0) {
      throw new Error('reminders:open does not accept arguments');
    }

    openReminders();
  });

  ipcMain.handle(REMINDERS_LIST_CHANNEL, (event, ...args: unknown[]) => {
    validateAppSender(event.sender);

    if (args.length > 0) {
      throw new Error('reminders:list does not accept arguments');
    }

    return getStoredReminders();
  });

  ipcMain.handle(REMINDERS_CREATE_CHANNEL, (event, input: unknown, ...args: unknown[]) => {
    validateAppSender(event.sender);

    if (args.length > 0 || !isCreateReminderInput(input)) {
      throw new Error('Invalid reminder input');
    }

    const now = new Date().toISOString();
    const reminder: Reminder = {
      id: crypto.randomUUID(),
      title: input.title.trim(),
      triggerAt: input.triggerAt,
      repeat: input.repeat,
      createdAt: now,
      updatedAt: now
    };
    setStoredReminders([...getStoredReminders(), reminder]);
    scheduleReminderDeadline();
    broadcastRemindersChanged();
    return reminder;
  });

  ipcMain.handle(REMINDERS_UPDATE_CHANNEL, (event, reminder: unknown, ...args: unknown[]) => {
    validateAppSender(event.sender);

    if (args.length > 0 || !isReminder(reminder)) {
      throw new Error('Invalid reminder');
    }

    const reminders = getStoredReminders();
    const existingIndex = reminders.findIndex((item) => item.id === reminder.id);

    if (existingIndex === -1) {
      throw new Error('Reminder not found');
    }
    const existing = reminders[existingIndex];
    if (reminder.updatedAt !== existing.updatedAt) throw new Error('Reminder changed; reload before updating');

    const updatedReminder: Reminder = {
      ...reminder,
      createdAt: existing.createdAt,
      title: reminder.title.trim(),
      presentedAt: reminder.triggerAt === existing.triggerAt ? existing.presentedAt ?? reminder.presentedAt : undefined,
      completedAt: reminder.triggerAt === existing.triggerAt ? existing.completedAt ?? reminder.completedAt : undefined,
      updatedAt: new Date(Math.max(Date.now(), Date.parse(existing.updatedAt) + 1)).toISOString()
    };
    reminders[existingIndex] = updatedReminder;
    setStoredReminders(reminders);
    scheduleReminderDeadline();
    broadcastRemindersChanged();
    return updatedReminder;
  });
}

function validateAppSender(sender: Electron.WebContents): void {
  const senderWindow = BrowserWindow.fromWebContents(sender);

  if (!senderWindow || senderWindow.isDestroyed()) {
    throw new Error('Reminder IPC denied');
  }
}

function broadcastRemindersChanged(): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      try { window.webContents.send(REMINDERS_CHANGED_CHANNEL); } catch { /* A closing renderer must not turn a committed save into a failed action. */ }
    }
  }
}

function isCreateReminderInput(value: unknown): value is CreateReminderInput {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const input = value as Partial<CreateReminderInput>;
  return isTitle(input.title) && isIsoDate(input.triggerAt) && isReminderRepeat(input.repeat);
}

function isReminder(value: unknown): value is Reminder {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const reminder = value as Partial<Reminder>;
  return (
    isTitle(reminder.title) &&
    isNonEmptyString(reminder.id, 120) &&
    isIsoDate(reminder.triggerAt) &&
    isReminderRepeat(reminder.repeat) &&
    isIsoDate(reminder.createdAt) &&
    isIsoDate(reminder.updatedAt) &&
    (reminder.recurrenceAnchorAt === undefined || isIsoDate(reminder.recurrenceAnchorAt)) &&
    (reminder.completedAt === undefined || isIsoDate(reminder.completedAt)) &&
    (reminder.presentedAt === undefined || isIsoDate(reminder.presentedAt))
  );
}

function isReminderRepeat(value: unknown): value is ReminderRepeat {
  return value === 'none' || value === 'daily' || value === 'weekly';
}

function isTitle(value: unknown): value is string {
  return isNonEmptyString(value, 80);
}

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
