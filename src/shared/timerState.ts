import type { ActiveTimerMode, PersistedTimerState, TimerCommand, TimerCompletion, TimerRuntime } from './timerTypes.js';

export function timerRemainingSeconds(runtime: TimerRuntime, now: number): number {
  return runtime.deadlineMs === undefined
    ? runtime.remainingSeconds
    : Math.min(runtime.totalSeconds, Math.max(0, Math.ceil((runtime.deadlineMs - now) / 1000)));
}

export function reconcileTimer(state: PersistedTimerState, now: number): PersistedTimerState {
  const runtime = state.runtime;
  return runtime?.deadlineMs !== undefined && runtime.deadlineMs <= now
    ? completeTimerSession(state, now)
    : state;
}

export function applyTimerCommand(state: PersistedTimerState, command: TimerCommand, now: number): PersistedTimerState {
  const runtime = state.runtime;
  if (command === 'startFocus') {
    if (runtime) return state;
    return { ...state, pendingCompletion: undefined, runtime: startSession('focus', state.settings.focusDurationSeconds, now) };
  }
  if (command === 'stop') return { ...state, runtime: undefined, pendingCompletion: undefined };
  if (!runtime) return state;
  if (command === 'skip') return completeTimerSession(state, now);
  if (command === 'pause' && runtime.deadlineMs !== undefined) {
    return { ...state, runtime: { ...runtime, remainingSeconds: timerRemainingSeconds(runtime, now), deadlineMs: undefined } };
  }
  if (command === 'resume' && runtime.deadlineMs === undefined) {
    return { ...state, runtime: { ...runtime, deadlineMs: now + runtime.remainingSeconds * 1000 } };
  }
  return state;
}

function completeTimerSession(state: PersistedTimerState, now: number): PersistedTimerState {
  const runtime = state.runtime;
  if (!runtime) return state;
  const completedFocusSessions = state.completedFocusSessions + Number(runtime.mode === 'focus');
  return {
    ...state,
    completedFocusSessions,
    pendingCompletion: { id: `${runtime.mode}:${runtime.deadlineMs ?? now}:${completedFocusSessions}`, completedMode: runtime.mode, completedAt: now },
    // Start one fresh break on recovery. Never fast-forward through unattended sessions.
    runtime: runtime.mode === 'focus' ? startSession('shortBreak', state.settings.shortBreakDurationSeconds, now) : undefined
  };
}

function startSession(mode: ActiveTimerMode, seconds: number, now: number): TimerRuntime {
  return { mode, deadlineMs: now + seconds * 1000, remainingSeconds: seconds, totalSeconds: seconds };
}

export function isTimerRuntime(value: unknown): value is TimerRuntime {
  if (!value || typeof value !== 'object') return false;
  const runtime = value as Partial<TimerRuntime>;
  return isActiveMode(runtime.mode) && isSeconds(runtime.totalSeconds) && isSeconds(runtime.remainingSeconds, true)
    && runtime.remainingSeconds! <= runtime.totalSeconds!
    && (runtime.deadlineMs === undefined || isTimestamp(runtime.deadlineMs));
}

export function isTimerCompletion(value: unknown): value is TimerCompletion {
  if (!value || typeof value !== 'object') return false;
  const completion = value as Partial<TimerCompletion>;
  return typeof completion.id === 'string' && completion.id.length > 0 && completion.id.length <= 120
    && isActiveMode(completion.completedMode) && isTimestamp(completion.completedAt);
}

function isActiveMode(value: unknown): value is ActiveTimerMode {
  return value === 'focus' || value === 'shortBreak' || value === 'longBreak';
}

function isSeconds(value: unknown, allowZero = false): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= (allowZero ? 0 : 1) && value <= 86_400;
}

function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 8_640_000_000_000_000;
}
