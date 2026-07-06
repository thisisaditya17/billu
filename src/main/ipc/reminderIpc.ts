import { BrowserWindow, ipcMain } from 'electron';
import crypto from 'node:crypto';
import {
  OPEN_REMINDERS_CHANNEL,
  REMINDERS_CHANGED_CHANNEL,
  REMINDERS_CREATE_CHANNEL,
  REMINDERS_LIST_CHANNEL,
  REMINDERS_UPDATE_CHANNEL
} from '../../shared/ipcChannels.js';
import type { CreateReminderInput, Reminder, ReminderRepeat } from '../../shared/reminderTypes.js';
import { getStoredReminders, setStoredReminders } from '../store.js';

export function registerReminderIpc(openReminders: () => void): void {
  ipcMain.handle(OPEN_REMINDERS_CHANNEL, (_event, ...args: unknown[]) => {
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

    const updatedReminder: Reminder = {
      ...reminder,
      title: reminder.title.trim(),
      updatedAt: new Date().toISOString()
    };
    reminders[existingIndex] = updatedReminder;
    setStoredReminders(reminders);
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
      window.webContents.send(REMINDERS_CHANGED_CHANNEL);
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
    (reminder.completedAt === undefined || isIsoDate(reminder.completedAt))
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
