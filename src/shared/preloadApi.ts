import type {
  NotificationRequest,
  NotificationResult,
  PersistedTimerState,
  TimerCommand,
  TimerCompletion,
  TimerMenuStatus
} from './timerTypes.js';
import type { CreateReminderInput, Reminder } from './reminderTypes.js';
import type { PetWindowLayoutContext } from './overlayPlacement.js';
import type { AppSettings } from './settingsTypes.js';

import type { CompanionState, PetCommand, PetLifecycleState } from './companionTypes.js';
import type { UpdateReadyNotice } from './updateTypes.js';

export type BilluApi = {
  platform: string;
  openSettings: () => Promise<void>;
  loadSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  onSettingsChanged: (callback: (settings: AppSettings) => void) => () => void;
  onChooseCat: (callback: () => void) => () => void;
  onUpdateReady: (callback: (notice: UpdateReadyNotice) => void) => () => void;
  showAbout: () => Promise<void>;
  showPet: () => Promise<void>;
  onPetCommand: (callback: (command: PetCommand) => void) => () => void;
  loadCompanionState: () => Promise<CompanionState>;
  saveCompanionState: (state: CompanionState) => Promise<CompanionState>;
  onCompanionStateChanged: (callback: (state: CompanionState) => void) => () => void;
  getPetLifecycle: () => Promise<PetLifecycleState>;
  onPetLifecycleChanged: (callback: (state: PetLifecycleState) => void) => () => void;
  setPetPointerInteractive: (interactive: boolean) => Promise<void>;
  onPetWindowLayoutChanged: (callback: (layout: PetWindowLayoutContext) => void) => () => void;
  performTimerCommand: (command: TimerCommand) => Promise<void>;
  consumeTimerCompletion: () => Promise<TimerCompletion | undefined>;
  onRemindersDue: (callback: (reminders: Reminder[]) => void) => () => void;
  takePendingReminderPresentation: () => Promise<Reminder[]>;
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
