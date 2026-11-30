import { BrowserWindow, Notification, powerMonitor } from 'electron';
import { TIMER_STATE_CHANGED_CHANNEL } from '../shared/ipcChannels.js';
import { applyTimerCommand, reconcileTimer } from '../shared/timerState.js';
import type { PersistedTimerState, TimerCommand, TimerCompletion } from '../shared/timerTypes.js';
import { getAppSettings, getPersistedTimerState, setPersistedTimerState } from './store.js';

let dueTimer: ReturnType<typeof setTimeout> | undefined;

export function initializeTimerDeadline(): void {
  powerMonitor.on('resume', reconcileInBackground);
  reconcileInBackground();
}

export function reconcileTimerDeadline(): PersistedTimerState {
  const state = getPersistedTimerState();
  const next = reconcileTimer(state, Date.now());
  if (next !== state) {
    persistAndBroadcastTimer(next);
    if (next.pendingCompletion && getAppSettings().notificationsEnabled && Notification.isSupported()) {
      try {
        new Notification({ title: 'Billu', body: next.pendingCompletion.completedMode === 'focus' ? 'Focus complete. Break time!' : 'Break complete. Ready for one more?', silent: true }).show();
      } catch { /* The persisted completion remains available in the pet window. */ }
    }
  } else scheduleDeadline(state);
  return next;
}

export function executeTimerCommand(command: TimerCommand): void {
  const state = reconcileTimerDeadline();
  const next = applyTimerCommand(state, command, Date.now());
  if (next !== state) persistAndBroadcastTimer(next);
}

export function consumeTimerCompletion(): TimerCompletion | undefined {
  const state = getPersistedTimerState();
  const completion = state.pendingCompletion;
  if (completion) persistAndBroadcastTimer({ ...state, pendingCompletion: undefined });
  return completion;
}

export function persistAndBroadcastTimer(state: PersistedTimerState): void {
  setPersistedTimerState(state);
  scheduleDeadline(state);
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      try { window.webContents.send(TIMER_STATE_CHANGED_CHANNEL, state); } catch { /* A closing renderer must not interrupt the remaining windows. */ }
    }
  }
}

function scheduleDeadline(state: PersistedTimerState): void {
  if (dueTimer) clearTimeout(dueTimer);
  dueTimer = undefined;
  if (state.runtime?.deadlineMs === undefined) return;
  dueTimer = setTimeout(reconcileInBackground, Math.max(0, Math.min(state.runtime.deadlineMs - Date.now(), 2_147_483_647)));
}

function reconcileInBackground(): void {
  try { reconcileTimerDeadline(); }
  catch {
    // A temporary disk failure must neither crash the app nor lose its deadline.
    if (dueTimer) clearTimeout(dueTimer);
    dueTimer = setTimeout(reconcileInBackground, 5000);
  }
}
