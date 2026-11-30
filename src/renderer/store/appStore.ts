import {
  DEFAULT_PERSISTED_TIMER_STATE,
  type PersistedTimerState,
  type TimerMenuStatus
} from '../../shared/timerTypes';
import type { CreateReminderInput, Reminder } from '../../shared/reminderTypes';
import type { AppSettings } from '../../shared/settingsTypes';

export async function loadAppSettings(): Promise<AppSettings> {
  return window.billu.loadSettings();
}

export async function saveAppSettings(settings: AppSettings): Promise<AppSettings> {
  return window.billu.saveSettings(settings);
}

export async function loadPersistedTimerState(): Promise<PersistedTimerState> {
  try {
    return await window.billu.loadTimerState();
  } catch {
    return DEFAULT_PERSISTED_TIMER_STATE;
  }
}

export async function savePersistedTimerState(state: PersistedTimerState): Promise<void> {
  await window.billu.saveTimerState(state);
}

export async function updateTimerMenuStatus(status: TimerMenuStatus): Promise<void> {
  try {
    await window.billu.updateTimerMenuStatus(status);
  } catch {
    // The renderer remains authoritative even if the menu mirror misses an update.
  }
}

export async function listStoredReminders(): Promise<Reminder[]> {
  try {
    return await window.billu.listReminders();
  } catch {
    return [];
  }
}

export async function createStoredReminder(input: CreateReminderInput): Promise<Reminder | undefined> {
  try {
    return await window.billu.createReminder(input);
  } catch {
    return undefined;
  }
}

export async function updateStoredReminder(reminder: Reminder): Promise<Reminder | undefined> {
  try {
    return await window.billu.updateReminder(reminder);
  } catch {
    return undefined;
  }
}
