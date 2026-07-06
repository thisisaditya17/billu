import { BrowserWindow, ipcMain } from 'electron';
import {
  TIMER_COMMAND_CHANNEL,
  TIMER_LOAD_STATE_CHANNEL,
  TIMER_SAVE_STATE_CHANNEL,
  TIMER_STATUS_CHANGED_CHANNEL
} from '../../shared/ipcChannels.js';
import { getPersistedTimerState, setPersistedTimerState } from '../store.js';
import type { PersistedTimerState, TimerCommand, TimerMenuStatus } from '../../shared/timerTypes.js';

const TIMER_COMMANDS = new Set<TimerCommand>(['startFocus', 'pause', 'resume', 'stop', 'skip']);

let menuStatus: TimerMenuStatus = {
  mode: 'idle',
  isRunning: false,
  canStartFocus: true,
  canPause: false,
  canResume: false,
  canStop: false
};

export function registerTimerIpc(getPetWindow: () => BrowserWindow | undefined): void {
  ipcMain.handle(TIMER_LOAD_STATE_CHANNEL, (event, ...args: unknown[]) => {
    validatePetWindowSender(event.sender, getPetWindow);

    if (args.length > 0) {
      throw new Error('timer:load-state does not accept arguments');
    }

    return getPersistedTimerState();
  });

  ipcMain.handle(TIMER_SAVE_STATE_CHANNEL, (event, state: unknown, ...args: unknown[]) => {
    validatePetWindowSender(event.sender, getPetWindow);

    if (args.length > 0 || !isPersistedTimerState(state)) {
      throw new Error('Invalid persisted timer state');
    }

    setPersistedTimerState(state);
  });

  ipcMain.handle(TIMER_STATUS_CHANGED_CHANNEL, (event, status: unknown, ...args: unknown[]) => {
    validatePetWindowSender(event.sender, getPetWindow);

    if (args.length > 0 || !isTimerMenuStatus(status)) {
      throw new Error('Invalid timer menu status');
    }

    menuStatus = status;
  });
}

export function getTimerMenuStatus(): TimerMenuStatus {
  return menuStatus;
}

export function sendTimerCommand(window: BrowserWindow, command: TimerCommand): void {
  if (!TIMER_COMMANDS.has(command)) {
    throw new Error(`Unsupported timer command: ${command}`);
  }

  window.webContents.send(TIMER_COMMAND_CHANNEL, command);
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
    isValidDuration(state.settings?.focusDurationSeconds) &&
    isValidDuration(state.settings?.shortBreakDurationSeconds) &&
    isValidDuration(state.settings?.longBreakDurationSeconds) &&
    typeof state.settings?.longBreakInterval === 'number' &&
    Number.isInteger(state.settings.longBreakInterval) &&
    state.settings.longBreakInterval > 0 &&
    state.settings.longBreakInterval <= 12
  );
}

function isValidDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 24 * 60 * 60;
}
