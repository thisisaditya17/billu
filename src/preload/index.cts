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
import type { CompanionState, PetCommand, PetLifecycleState } from '../shared/companionTypes';
import type { UpdateReadyNotice } from '../shared/updateTypes';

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
// A complete record makes adding a command without its preload bridge a type error.
const PET_COMMANDS = {
  pet: true, wave: true, jump: true, spin: true, happy: true, dance: true,
  nuzzle: true, peek: true, scoot: true, boop: true,
  surprise: true, routine: true, nap: true, wake: true, specialDay: true
} satisfies Record<PetCommand, true>;
let petCommandSubscribers = 0;
const TIMER_COMMANDS = new Set<TimerCommand>(['startFocus', 'pause', 'resume', 'stop', 'skip']);
const lifecycleSubscribers = new Set<(state: PetLifecycleState) => void>();
let nativeLifecycle: PetLifecycleState = { visible: false, suspended: false };
let lifecycleRevision = 0;
let lifecycleRequest = 0;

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
  onChooseCat: (callback: () => void) => subscribe('settings:choose-cat', callback),
  // The sandboxed preload cannot load shared validators, so the small notice is checked here.
  onUpdateReady: (callback: (notice: UpdateReadyNotice) => void) => subscribe<unknown>('update:ready', (notice) => {
    const value = notice as Partial<UpdateReadyNotice> | null;
    if (value && typeof value.version === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(value.version) &&
        typeof value.headline === 'string' && value.headline.length <= 80) {
      callback({ version: value.version, headline: value.headline });
    }
  }),
  showAbout: () => ipcRenderer.invoke(SHOW_ABOUT_CHANNEL),
  showPet: () => ipcRenderer.invoke('pet-window:show'),
  loadCompanionState: () => ipcRenderer.invoke('companion:load'),
  saveCompanionState: (state: CompanionState) => ipcRenderer.invoke('companion:save', state),
  getPetLifecycle: () => readPetLifecycle(),
  setPetPointerInteractive: (interactive: boolean) => ipcRenderer.invoke('pet-window:pointer-interactive', interactive),
  performTimerCommand: (command: TimerCommand) => ipcRenderer.invoke('timer:perform-command', command),
  consumeTimerCompletion: () => ipcRenderer.invoke('timer:consume-completion'),
  onPetCommand: (callback: (command: PetCommand) => void) => {
    const unsubscribe = subscribe<unknown>('pet:command', (command) => {
      if (typeof command === 'string' && Object.hasOwn(PET_COMMANDS, command)) callback(command as PetCommand);
    });
    if (++petCommandSubscribers === 1) {
      void ipcRenderer.invoke('pet:command-listening', true).catch(() => undefined);
    }
    let subscribed = true;
    return () => {
      if (!subscribed) return;
      subscribed = false;
      unsubscribe();
      if (--petCommandSubscribers === 0) {
        void ipcRenderer.invoke('pet:command-listening', false).catch(() => undefined);
      }
    };
  },
  onCompanionStateChanged: (callback: (state: CompanionState) => void) => subscribe('companion:changed', callback),
  onPetLifecycleChanged: subscribePetLifecycle,
  onPetWindowLayoutChanged: (callback: (layout: PetWindowLayoutContext) => void) => subscribe('pet-window:layout-changed', callback),
  onRemindersDue: (callback: (reminders: Reminder[]) => void) => subscribe('reminders:due', callback),
  takePendingReminderPresentation: () => ipcRenderer.invoke('reminders:take-presentation'),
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

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

function effectivePetLifecycle(): PetLifecycleState {
  return { ...nativeLifecycle, visible: nativeLifecycle.visible && !document.hidden };
}

function emitPetLifecycle(): void {
  const state = effectivePetLifecycle();
  for (const listener of lifecycleSubscribers) listener(state);
}

async function readPetLifecycle(): Promise<PetLifecycleState> {
  const revision = lifecycleRevision;
  const request = ++lifecycleRequest;
  const state: PetLifecycleState = await ipcRenderer.invoke('pet-window:lifecycle');
  // A native event, page transition or newer read has more recent information.
  if (revision === lifecycleRevision && request === lifecycleRequest) {
    nativeLifecycle = state;
    emitPetLifecycle();
  }
  return effectivePetLifecycle();
}

function onNativePetLifecycle(_event: Electron.IpcRendererEvent, state: PetLifecycleState): void {
  lifecycleRevision++;
  nativeLifecycle = state;
  emitPetLifecycle();
}

function onPetVisibilityChange(): void {
  lifecycleRevision++;
  // macOS app.hide()/Cmd+H can omit BrowserWindow hide events. Page visibility
  // still stops animation immediately without treating ordinary blur as hiding.
  if (document.hidden) emitPetLifecycle();
  else void readPetLifecycle().catch(() => undefined);
}

function subscribePetLifecycle(callback: (state: PetLifecycleState) => void): () => void {
  if (lifecycleSubscribers.size === 0) {
    ipcRenderer.on('pet-window:lifecycle-changed', onNativePetLifecycle);
    document.addEventListener('visibilitychange', onPetVisibilityChange);
  }
  lifecycleSubscribers.add(callback);
  let subscribed = true;
  return () => {
    if (!subscribed) return;
    subscribed = false;
    lifecycleSubscribers.delete(callback);
    if (lifecycleSubscribers.size === 0) {
      ipcRenderer.removeListener('pet-window:lifecycle-changed', onNativePetLifecycle);
      document.removeEventListener('visibilitychange', onPetVisibilityChange);
      lifecycleRevision++;
    }
  };
}
