import { contextBridge, ipcRenderer } from 'electron';
import type {
  NotificationRequest,
  PersistedTimerState,
  TimerCommand,
  TimerMenuStatus
} from '../shared/timerTypes';
import type { CreateReminderInput, Reminder } from '../shared/reminderTypes';
import type { PetWindowLayoutContext } from '../shared/overlayPlacement';
import type { AppSettings } from '../shared/settingsTypes';

const OPEN_SETTINGS_CHANNEL = 'settings:open';
const SETTINGS_LOAD_CHANNEL = 'settings:load';
const SETTINGS_SAVE_CHANNEL = 'settings:save';
const SETTINGS_CHANGED_CHANNEL = 'settings:changed';
const SHOW_ABOUT_CHANNEL = 'app:show-about';
const HIDE_PET_FOR_ONE_HOUR_CHANNEL = 'pet-window:hide-one-hour';
const MOVE_PET_WINDOW_BY_CHANNEL = 'pet-window:move-by';
const PET_WINDOW_LAYOUT_CHANNEL = 'pet-window:layout';
const TIMER_COMMAND_CHANNEL = 'timer:command';
const TIMER_LOAD_STATE_CHANNEL = 'timer:load-state';
const TIMER_SAVE_STATE_CHANNEL = 'timer:save-state';
const TIMER_STATE_CHANGED_CHANNEL = 'timer:state-changed';
const TIMER_STATUS_CHANGED_CHANNEL = 'timer:status-changed';
const SHOW_NOTIFICATION_CHANNEL = 'notification:show';
const OPEN_REMINDERS_CHANNEL = 'reminders:open';
const REMINDERS_LIST_CHANNEL = 'reminders:list';
const REMINDERS_CREATE_CHANNEL = 'reminders:create';
const REMINDERS_UPDATE_CHANNEL = 'reminders:update';
const REMINDERS_CHANGED_CHANNEL = 'reminders:changed';
const TIMER_COMMANDS = new Set<TimerCommand>(['startFocus', 'pause', 'resume', 'stop', 'skip']);

contextBridge.exposeInMainWorld('billu', {
  platform: process.platform,
  openSettings: () => ipcRenderer.invoke(OPEN_SETTINGS_CHANNEL),
  loadSettings: () => ipcRenderer.invoke(SETTINGS_LOAD_CHANNEL),
  saveSettings: (settings: AppSettings) => ipcRenderer.invoke(SETTINGS_SAVE_CHANNEL, settings),
  onSettingsChanged: (callback: (settings: AppSettings) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, settings: AppSettings) => callback(settings);

    ipcRenderer.on(SETTINGS_CHANGED_CHANNEL, listener);
    return () => ipcRenderer.removeListener(SETTINGS_CHANGED_CHANNEL, listener);
  },
  showAbout: () => ipcRenderer.invoke(SHOW_ABOUT_CHANNEL),
  hidePetForOneHour: () => ipcRenderer.invoke(HIDE_PET_FOR_ONE_HOUR_CHANNEL),
  openReminders: () => ipcRenderer.invoke(OPEN_REMINDERS_CHANNEL),
  movePetWindowBy: (delta: unknown) => ipcRenderer.invoke(MOVE_PET_WINDOW_BY_CHANNEL, delta),
  getPetWindowLayout: () => ipcRenderer.invoke(PET_WINDOW_LAYOUT_CHANNEL) as Promise<PetWindowLayoutContext>,
  loadTimerState: () => ipcRenderer.invoke(TIMER_LOAD_STATE_CHANNEL),
  saveTimerState: (state: PersistedTimerState) => ipcRenderer.invoke(TIMER_SAVE_STATE_CHANNEL, state),
  onTimerStateChanged: (callback: (state: PersistedTimerState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: PersistedTimerState) => callback(state);

    ipcRenderer.on(TIMER_STATE_CHANGED_CHANNEL, listener);
    return () => ipcRenderer.removeListener(TIMER_STATE_CHANGED_CHANNEL, listener);
  },
  updateTimerMenuStatus: (status: TimerMenuStatus) => ipcRenderer.invoke(TIMER_STATUS_CHANGED_CHANNEL, status),
  onTimerCommand: (callback: (command: TimerCommand) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, command: unknown) => {
      if (TIMER_COMMANDS.has(command as TimerCommand)) {
        callback(command as TimerCommand);
      }
    };

    ipcRenderer.on(TIMER_COMMAND_CHANNEL, listener);
    return () => ipcRenderer.removeListener(TIMER_COMMAND_CHANNEL, listener);
  },
  showNotification: (request: NotificationRequest) => ipcRenderer.invoke(SHOW_NOTIFICATION_CHANNEL, request),
  listReminders: () => ipcRenderer.invoke(REMINDERS_LIST_CHANNEL),
  createReminder: (input: CreateReminderInput) => ipcRenderer.invoke(REMINDERS_CREATE_CHANNEL, input),
  updateReminder: (reminder: Reminder) => ipcRenderer.invoke(REMINDERS_UPDATE_CHANNEL, reminder),
  onRemindersChanged: (callback: () => void) => {
    const listener = () => callback();

    ipcRenderer.on(REMINDERS_CHANGED_CHANNEL, listener);
    return () => ipcRenderer.removeListener(REMINDERS_CHANGED_CHANNEL, listener);
  },
  versions: {
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    node: process.versions.node
  }
});
