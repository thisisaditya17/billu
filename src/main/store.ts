import Store from 'electron-store';
import { app, type Rectangle } from 'electron';
import {
  DEFAULT_PERSISTED_TIMER_STATE,
  TIMER_DURATION_LIMITS_MINUTES,
  type PersistedTimerState,
  type TimerPreferences,
  type TimerSettings
} from '../shared/timerTypes.js';
import type { Reminder, ReminderRepeat } from '../shared/reminderTypes.js';
import type { AppSettings } from '../shared/settingsTypes.js';
import { APP_SETTINGS_VERSION, isAppSettings, migrateAppSettings } from '../shared/settingsValidation.js';
import { DEFAULT_COMPANION_STATE, isCompanionState, type CompanionState } from '../shared/companionTypes.js';
import { isTimerRuntime, isTimerCompletion } from '../shared/timerState.js';
import { createPreferenceDeserializer } from './preferenceRecovery.js';

export type StoredWindowBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type BilluStore = {
  appSettings?: AppSettings;
  appSettingsVersion?: number;
  companion?: CompanionState;
  petWindowBounds?: StoredWindowBounds;
  timer?: PersistedTimerState;
  reminders?: Reminder[];
};

const store = new Store<BilluStore>({
  name: 'billu-preferences',
  deserialize: createPreferenceDeserializer(app.getPath('userData'))
});

export function getPetWindowBounds(): StoredWindowBounds | undefined {
  const bounds = store.get('petWindowBounds');
  return isStoredWindowBounds(bounds) ? bounds : undefined;
}

export function setPetWindowBounds(bounds: Rectangle): void {
  store.set('petWindowBounds', {
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.round(bounds.width),
    height: Math.round(bounds.height)
  });
}

export function getAppSettings(): AppSettings {
  const settings = store.get('appSettings');
  if (store.get('appSettingsVersion') === APP_SETTINGS_VERSION && isAppSettings(settings)) return settings;
  const migrated = migrateAppSettings(settings);
  store.set({ appSettings: migrated, appSettingsVersion: APP_SETTINGS_VERSION });
  return migrated;
}

export function setAppSettings(settings: AppSettings): AppSettings {
  if (!isAppSettings(settings)) {
    throw new Error('Invalid app settings');
  }

  store.set({ appSettings: settings, appSettingsVersion: APP_SETTINGS_VERSION });
  return settings;
}

export function getPersistedTimerState(): PersistedTimerState {
  const persistedTimer = store.get('timer');
  if (!isPersistedTimerState(persistedTimer)) return DEFAULT_PERSISTED_TIMER_STATE;
  return {
    ...persistedTimer,
    runtime: isTimerRuntime(persistedTimer.runtime) ? persistedTimer.runtime : undefined,
    pendingCompletion: isTimerCompletion(persistedTimer.pendingCompletion) ? persistedTimer.pendingCompletion : undefined
  };
}

export function setPersistedTimerState(timer: PersistedTimerState): void {
  if (!isPersistedTimerState(timer) ||
      (timer.runtime !== undefined && !isTimerRuntime(timer.runtime)) ||
      (timer.pendingCompletion !== undefined && !isTimerCompletion(timer.pendingCompletion))) {
    throw new Error('Invalid timer state');
  }

  store.set('timer', timer);
}

export function getStoredReminders(): Reminder[] {
  const reminders = store.get('reminders');
  return Array.isArray(reminders) ? reminders.filter(isReminder).sort(compareReminders) : [];
}

export function setStoredReminders(reminders: Reminder[]): void {
  if (!Array.isArray(reminders) || !reminders.every(isReminder)) {
    throw new Error('Invalid reminders');
  }

  store.set('reminders', [...reminders].sort(compareReminders));
}

function isStoredWindowBounds(value: unknown): value is StoredWindowBounds {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const bounds = value as Partial<StoredWindowBounds>;
  return [bounds.x, bounds.y, bounds.width, bounds.height].every(
    (part) => typeof part === 'number' && Number.isFinite(part)
  );
}

function isPersistedTimerState(value: unknown): value is PersistedTimerState {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const timer = value as Partial<PersistedTimerState>;
  return (
    isTimerSettings(timer.settings) &&
    isTimerPreferences(timer.preferences) &&
    typeof timer.completedFocusSessions === 'number' &&
    Number.isInteger(timer.completedFocusSessions) &&
    timer.completedFocusSessions >= 0
  );
}

function isTimerSettings(value: unknown): value is TimerSettings {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const settings = value as Partial<TimerSettings>;
  return (
    isDurationWithinMinutes(
      settings.focusDurationSeconds,
      TIMER_DURATION_LIMITS_MINUTES.focus.min,
      TIMER_DURATION_LIMITS_MINUTES.focus.max
    ) &&
    isDurationWithinMinutes(
      settings.shortBreakDurationSeconds,
      TIMER_DURATION_LIMITS_MINUTES.shortBreak.min,
      TIMER_DURATION_LIMITS_MINUTES.shortBreak.max
    ) &&
    isPositiveDuration(settings.longBreakDurationSeconds) &&
    typeof settings.longBreakInterval === 'number' &&
    Number.isInteger(settings.longBreakInterval) &&
    settings.longBreakInterval > 0 &&
    settings.longBreakInterval <= 12
  );
}

function isTimerPreferences(value: unknown): value is TimerPreferences {
  if (!value || typeof value !== 'object') {
    return false;
  }

  return typeof (value as Partial<TimerPreferences>).showTimerBubble === 'boolean';
}

function isPositiveDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 24 * 60 * 60;
}

function isDurationWithinMinutes(value: unknown, minMinutes: number, maxMinutes: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= minMinutes * 60 &&
    value <= maxMinutes * 60
  );
}

function isReminder(value: unknown): value is Reminder {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const reminder = value as Partial<Reminder>;
  return (
    isNonEmptyString(reminder.id, 120) &&
    isNonEmptyString(reminder.title, 80) &&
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

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function compareReminders(a: Reminder, b: Reminder): number {
  return Date.parse(a.triggerAt) - Date.parse(b.triggerAt);
}

export function getCompanionState(): CompanionState {
  const state = store.get('companion');
  return isCompanionState(state) ? state : { ...DEFAULT_COMPANION_STATE };
}

export function setCompanionState(state: CompanionState): CompanionState {
  if (!isCompanionState(state)) throw new Error('Invalid companion state');
  store.set('companion', state);
  return state;
}
