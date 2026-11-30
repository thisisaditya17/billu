import { BrowserWindow, dialog, ipcMain } from 'electron';
import {
  TIMER_LOAD_STATE_CHANNEL,
  TIMER_SAVE_STATE_CHANNEL,
  TIMER_PERFORM_COMMAND_CHANNEL,
  TIMER_CONSUME_COMPLETION_CHANNEL,
  TIMER_STATUS_CHANGED_CHANNEL
} from '../../shared/ipcChannels.js';
import { getPersistedTimerState } from '../store.js';
import { isTimerCompletion, isTimerRuntime } from '../../shared/timerState.js';
import { consumeTimerCompletion, executeTimerCommand, initializeTimerDeadline, persistAndBroadcastTimer, reconcileTimerDeadline } from '../timerDeadline.js';
import {
  TIMER_DURATION_LIMITS_MINUTES,
  type PersistedTimerState,
  type TimerCommand,
  type TimerMenuStatus
} from '../../shared/timerTypes.js';

const TIMER_COMMANDS = new Set<TimerCommand>(['startFocus', 'pause', 'resume', 'stop', 'skip']);
let failureDialogOpen = false;

let menuStatus: TimerMenuStatus = {
  mode: 'idle',
  isRunning: false,
  canStartFocus: true,
  canPause: false,
  canResume: false,
  canStop: false
};

type TimerIpcOptions = {
  getPetWindow: () => BrowserWindow | undefined;
  getSettingsWindow: () => BrowserWindow | undefined;
};

export function registerTimerIpc(options: TimerIpcOptions): void {
  initializeTimerDeadline();
  ipcMain.handle(TIMER_PERFORM_COMMAND_CHANNEL, (event, command: unknown, ...args: unknown[]) => {
    validatePetWindowSender(event.sender, options.getPetWindow);
    if (args.length || typeof command !== 'string' || !TIMER_COMMANDS.has(command as TimerCommand)) throw new Error('Invalid timer command');
    executeTimerCommand(command as TimerCommand);
  });
  ipcMain.handle(TIMER_CONSUME_COMPLETION_CHANNEL, (event, ...args: unknown[]) => {
    validatePetWindowSender(event.sender, options.getPetWindow);
    if (args.length) throw new Error('Timer completion does not accept arguments');
    return consumeTimerCompletion();
  });
  ipcMain.handle(TIMER_LOAD_STATE_CHANNEL, (event, ...args: unknown[]) => {
    validateTimerStateSender(event.sender, options);

    if (args.length > 0) {
      throw new Error('timer:load-state does not accept arguments');
    }

    return reconcileTimerDeadline();
  });

  ipcMain.handle(TIMER_SAVE_STATE_CHANNEL, (event, state: unknown, ...args: unknown[]) => {
    validateTimerStateSender(event.sender, options);

    if (args.length > 0 || !isPersistedTimerState(state)) {
      throw new Error('Invalid persisted timer state');
    }

    // Settings windows may have an older countdown snapshot; only the main process owns runtime.
    persistAndBroadcastTimer({ ...getPersistedTimerState(), settings: state.settings, preferences: state.preferences });
  });

  ipcMain.handle(TIMER_STATUS_CHANGED_CHANNEL, (event, status: unknown, ...args: unknown[]) => {
    validatePetWindowSender(event.sender, options.getPetWindow);

    if (args.length > 0 || !isTimerMenuStatus(status)) {
      throw new Error('Invalid timer menu status');
    }

    menuStatus = status;
  });
}

function validateTimerStateSender(sender: Electron.WebContents, options: TimerIpcOptions): void {
  const senderWindow = BrowserWindow.fromWebContents(sender);
  const allowedWindows = [options.getPetWindow(), options.getSettingsWindow()];

  if (!senderWindow || senderWindow.isDestroyed() || !allowedWindows.some((window) => window === senderWindow)) {
    throw new Error('Timer state IPC denied');
  }
}

export function getTimerMenuStatus(): TimerMenuStatus {
  const { runtime, settings } = getPersistedTimerState();
  const focusDurationSeconds = settings.focusDurationSeconds;
  if (!runtime) return { ...menuStatus, mode: 'idle', isRunning: false, canStartFocus: true, canPause: false, canResume: false, canStop: false, focusDurationSeconds };
  const isRunning = runtime.deadlineMs !== undefined;
  const remainingSeconds = runtime.deadlineMs === undefined
    ? runtime.remainingSeconds : Math.max(0, Math.ceil((runtime.deadlineMs - Date.now()) / 1000));
  return {
    mode: isRunning ? runtime.mode : 'paused', isRunning, canStartFocus: false, canPause: isRunning, canResume: !isRunning, canStop: true,
    session: runtime.mode, remainingSeconds, focusDurationSeconds
  };
}

export function sendTimerCommand(window: BrowserWindow, command: TimerCommand): void {
  if (!TIMER_COMMANDS.has(command)) {
    throw new Error(`Unsupported timer command: ${command}`);
  }

  if (window.isDestroyed()) return;
  try { executeTimerCommand(command); }
  catch {
    // Native menu callbacks have no rejected IPC promise to contain disk errors.
    // Keep the last persisted timer and let the user retry without crashing the app.
    if (failureDialogOpen || window.isDestroyed()) return;
    failureDialogOpen = true;
    try {
      void dialog.showMessageBox(window, { type: 'error', title: 'Timer', message: 'Could not update the timer.',
        detail: 'Please try that action again.', buttons: ['OK'] })
        .catch(() => undefined).finally(() => { failureDialogOpen = false; });
    } catch { failureDialogOpen = false; }
  }
}

function validatePetWindowSender(
  sender: Electron.WebContents,
  getPetWindow: () => BrowserWindow | undefined
): void {
  const petWindow = getPetWindow();
  const senderWindow = BrowserWindow.fromWebContents(sender);

  if (!petWindow || petWindow.isDestroyed() || senderWindow !== petWindow) {
    throw new Error('Timer IPC denied');
  }
}

function isTimerMenuStatus(value: unknown): value is TimerMenuStatus {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const status = value as Partial<TimerMenuStatus>;
  return (
    isTimerMode(status.mode) &&
    typeof status.isRunning === 'boolean' &&
    typeof status.canStartFocus === 'boolean' &&
    typeof status.canPause === 'boolean' &&
    typeof status.canResume === 'boolean' &&
    typeof status.canStop === 'boolean'
  );
}

function isTimerMode(value: unknown): value is TimerMenuStatus['mode'] {
  return (
    value === 'idle' ||
    value === 'focus' ||
    value === 'shortBreak' ||
    value === 'longBreak' ||
    value === 'paused'
  );
}

function isPersistedTimerState(value: unknown): value is PersistedTimerState {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const state = value as Partial<PersistedTimerState>;
  return (
    Boolean(state.settings) &&
    Boolean(state.preferences) &&
    typeof state.preferences?.showTimerBubble === 'boolean' &&
    typeof state.completedFocusSessions === 'number' &&
    Number.isInteger(state.completedFocusSessions) &&
    state.completedFocusSessions >= 0 &&
    isFocusDuration(state.settings?.focusDurationSeconds) &&
    isShortBreakDuration(state.settings?.shortBreakDurationSeconds) &&
    isValidDuration(state.settings?.longBreakDurationSeconds) &&
    typeof state.settings?.longBreakInterval === 'number' &&
    Number.isInteger(state.settings.longBreakInterval) &&
    state.settings.longBreakInterval > 0 &&
    state.settings.longBreakInterval <= 12 &&
    (state.runtime === undefined || isTimerRuntime(state.runtime)) &&
    (state.pendingCompletion === undefined || isTimerCompletion(state.pendingCompletion))
  );
}

function isValidDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 24 * 60 * 60;
}

function isFocusDuration(value: unknown): value is number {
  return isDurationWithinMinutes(value, TIMER_DURATION_LIMITS_MINUTES.focus.min, TIMER_DURATION_LIMITS_MINUTES.focus.max);
}

function isShortBreakDuration(value: unknown): value is number {
  return isDurationWithinMinutes(
    value,
    TIMER_DURATION_LIMITS_MINUTES.shortBreak.min,
    TIMER_DURATION_LIMITS_MINUTES.shortBreak.max
  );
}

function isDurationWithinMinutes(value: unknown, minMinutes: number, maxMinutes: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= minMinutes * 60 &&
    value <= maxMinutes * 60
  );
}
