import type {
  NotificationRequest,
  NotificationResult,
  PersistedTimerState,
  TimerCommand,
  TimerMenuStatus
} from './timerTypes.js';
import type { CreateReminderInput, Reminder } from './reminderTypes.js';
import type { PetWindowLayoutContext } from './overlayPlacement.js';
import type { AppSettings } from './settingsTypes.js';

export type BilluApi = {
  platform: string;
  openSettings: () => Promise<void>;
  loadSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  onSettingsChanged: (callback: (settings: AppSettings) => void) => () => void;
  showAbout: () => Promise<void>;
  hidePetForOneHour: () => Promise<void>;
  openReminders: () => Promise<void>;
  movePetWindowBy: (delta: WindowMoveDelta) => Promise<void>;
  getPetWindowLayout: () => Promise<PetWindowLayoutContext>;
  loadTimerState: () => Promise<PersistedTimerState>;
  saveTimerState: (state: PersistedTimerState) => Promise<void>;
  onTimerStateChanged: (callback: (state: PersistedTimerState) => void) => () => void;
  updateTimerMenuStatus: (status: TimerMenuStatus) => Promise<void>;
  onTimerCommand: (callback: (command: TimerCommand) => void) => () => void;
  showNotification: (request: NotificationRequest) => Promise<NotificationResult>;
  listReminders: () => Promise<Reminder[]>;
  createReminder: (input: CreateReminderInput) => Promise<Reminder>;
  updateReminder: (reminder: Reminder) => Promise<Reminder>;
  onRemindersChanged: (callback: () => void) => () => void;
  versions: {
    chrome: string;
    electron: string;
    node: string;
  };
};

export type WindowMoveDelta = {
  deltaX: number;
  deltaY: number;
};
