import {
  DEFAULT_PERSISTED_TIMER_STATE,
  TIMER_DURATION_LIMITS_MINUTES,
  type ActiveTimerMode,
  type PersistedTimerState,
  type TimerCommand,
  type TimerMenuStatus,
  type TimerMode,
  type TimerSettings
} from '../../shared/timerTypes';
import { timerRemainingSeconds } from '../../shared/timerState';
import { savePersistedTimerState, updateTimerMenuStatus } from '../store/appStore';

export type TimerSnapshot = {
  mode: TimerMode;
  activeMode?: ActiveTimerMode;
  remainingSeconds: number;
  totalSeconds: number;
  isRunning: boolean;
  settings: TimerSettings;
  completedFocusSessions: number;
  showTimerBubble: boolean;
  revision: number;
};

export type TimerEvent =
  | { type: 'focusStarted' }
  | { type: 'focusCompleted'; completedFocusSessions: number; nextBreakMode: 'shortBreak' | 'longBreak' }
  | { type: 'breakCompleted'; completedBreakMode: 'shortBreak' | 'longBreak' }
  | { type: 'timerStopped' };

type TimerListener = () => void;
type TimerEventListener = (event: TimerEvent) => void;

export class TimerService {
  private eventListeners = new Set<TimerEventListener>();
  private initialized?: Promise<void>;
  private listeners = new Set<TimerListener>();
  private persistedState = DEFAULT_PERSISTED_TIMER_STATE;
  private snapshot = createSnapshot(DEFAULT_PERSISTED_TIMER_STATE, 0);
  private tickerId?: number;
  private unsubscribers: (() => void)[] = [];
  private lastMenuStatus?: string;
  private consumingCompletion = false;
  private visible = false;
  private generation = 0;

  getSnapshot(): TimerSnapshot { return this.snapshot; }

  initialize(): Promise<void> {
    if (!this.initialized) {
      const generation = this.generation;
      this.initialized = this.load().catch((error: unknown) => {
        if (generation === this.generation) this.dispose();
        throw error;
      });
    }
    return this.initialized;
  }

  subscribe(listener: TimerListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribeEvents(listener: TimerEventListener): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  async handleCommand(command: TimerCommand): Promise<boolean> {
    try {
      await this.initialize();
      await window.billu.performTimerCommand(command);
      return true;
    } catch { return false; }
  }

  startFocus(): Promise<boolean> { return this.handleCommand('startFocus'); }
  pause(): Promise<boolean> { return this.handleCommand('pause'); }
  resume(): Promise<boolean> { return this.handleCommand('resume'); }
  stop(): Promise<boolean> { return this.handleCommand('stop'); }
  skip(): Promise<boolean> { return this.handleCommand('skip'); }

  async updateSettings(settings: TimerSettings): Promise<void> {
    await this.initialize();
    await savePersistedTimerState({ ...this.persistedState, settings: normalizeTimerSettings(settings) });
  }

  private async load(): Promise<void> {
    const generation = this.generation;
    let receivedState = false;
    let receivedLifecycle = false;
    this.unsubscribers.push(window.billu.onTimerStateChanged((state) => {
      receivedState = true;
      this.applyState(state, true);
    }));
    if (isPetRenderer()) {
      this.unsubscribers.push(window.billu.onPetLifecycleChanged((lifecycle) => {
        receivedLifecycle = true;
        this.visible = lifecycle.visible && !lifecycle.suspended;
        this.refreshSnapshot();
        if (this.visible && this.persistedState.pendingCompletion) void this.consumeCompletion();
      }));
      const lifecycle = await window.billu.getPetLifecycle();
      if (generation !== this.generation) return;
      if (!receivedLifecycle) this.visible = lifecycle.visible && !lifecycle.suspended;
    }
    const state = await window.billu.loadTimerState();
    if (generation !== this.generation) return;
    if (!receivedState) this.applyState(state, false);
    else {
      this.refreshSnapshot();
      if (this.visible && this.persistedState.pendingCompletion) void this.consumeCompletion();
    }
  }

  private applyState(state: PersistedTimerState, announceStart: boolean): void {
    const previous = this.persistedState.runtime;
    this.persistedState = state;
    this.refreshSnapshot();
    if (announceStart && !previous && state.runtime?.mode === 'focus') this.emitEvent({ type: 'focusStarted' });
    if (state.pendingCompletion && this.visible && isPetRenderer()) void this.consumeCompletion();
  }

  private async consumeCompletion(): Promise<void> {
    if (this.consumingCompletion) return;
    this.consumingCompletion = true;
    const generation = this.generation;
    const pendingId = this.persistedState.pendingCompletion?.id;
    let consumed = false;
    try {
      // The main process persists acknowledgement before returning, so reload cannot replay a completion.
      const completion = await window.billu.consumeTimerCompletion();
      if (generation !== this.generation) return;
      consumed = true;
      if (completion?.completedMode === 'focus') {
        this.emitEvent({ type: 'focusCompleted', completedFocusSessions: this.persistedState.completedFocusSessions, nextBreakMode: 'shortBreak' });
      } else if (completion) {
        this.emitEvent({ type: 'breakCompleted', completedBreakMode: completion.completedMode });
      }
    } catch { /* A failed claim leaves the persisted completion available for recovery. */ }
    finally {
      if (generation === this.generation) {
        this.consumingCompletion = false;
        // A second deadline can arrive while the first acknowledgement is in flight.
        if (consumed && this.visible && this.persistedState.pendingCompletion && this.persistedState.pendingCompletion.id !== pendingId) void this.consumeCompletion();
      }
    }
  }

  private refreshSnapshot(): void {
    this.stopTicker();
    const next = createSnapshot(this.persistedState, this.snapshot.revision);
    if (!sameSnapshot(this.snapshot, next)) {
      this.snapshot = { ...next, revision: this.snapshot.revision + 1 };
      this.emit();
    }
    const deadline = this.persistedState.runtime?.deadlineMs;
    if (deadline !== undefined && deadline > Date.now() && this.visible && isPetRenderer()) {
      // Wake only when the displayed second changes. Semantic completion belongs to the main process.
      const delay = Math.max(1, (deadline - Date.now()) % 1000 || 1000);
      this.tickerId = window.setTimeout(() => this.refreshSnapshot(), delay);
    }
  }

  private stopTicker(): void {
    if (this.tickerId !== undefined) window.clearTimeout(this.tickerId);
    this.tickerId = undefined;
  }

  private emit(): void {
    const status = getTimerMenuStatus(this.snapshot);
    const key = JSON.stringify(status);
    if (isPetRenderer() && key !== this.lastMenuStatus) {
      this.lastMenuStatus = key;
      void updateTimerMenuStatus(status);
    }
    for (const listener of this.listeners) listener();
  }

  private emitEvent(event: TimerEvent): void {
    for (const listener of this.eventListeners) listener(event);
  }

  dispose(): void {
    this.generation += 1;
    this.visible = false;
    this.consumingCompletion = false;
    this.stopTicker();
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers = [];
    this.initialized = undefined;
  }
}

export const timerService = new TimerService();

export function getTimerMenuStatus(snapshot: TimerSnapshot): TimerMenuStatus {
  return { mode: snapshot.mode, isRunning: snapshot.isRunning, canStartFocus: snapshot.mode === 'idle', canPause: snapshot.isRunning, canResume: snapshot.mode === 'paused', canStop: snapshot.mode !== 'idle' };
}

function createSnapshot(state: PersistedTimerState, revision: number): TimerSnapshot {
  const runtime = state.runtime;
  return {
    mode: runtime ? (runtime.deadlineMs === undefined ? 'paused' : runtime.mode) : 'idle',
    activeMode: runtime?.mode,
    remainingSeconds: runtime ? timerRemainingSeconds(runtime, Date.now()) : state.settings.focusDurationSeconds,
    totalSeconds: runtime?.totalSeconds ?? state.settings.focusDurationSeconds,
    isRunning: runtime?.deadlineMs !== undefined,
    settings: state.settings,
    completedFocusSessions: state.completedFocusSessions,
    showTimerBubble: state.preferences.showTimerBubble,
    revision
  };
}

function sameSnapshot(a: TimerSnapshot, b: TimerSnapshot): boolean { return JSON.stringify(a) === JSON.stringify(b); }

function normalizeTimerSettings(settings: TimerSettings): TimerSettings {
  const clamp = (seconds: number, limits: { min: number; max: number }) => Math.min(limits.max, Math.max(limits.min, Math.round(seconds / 60) || limits.min)) * 60;
  return { ...settings, focusDurationSeconds: clamp(settings.focusDurationSeconds, TIMER_DURATION_LIMITS_MINUTES.focus), shortBreakDurationSeconds: clamp(settings.shortBreakDurationSeconds, TIMER_DURATION_LIMITS_MINUTES.shortBreak) };
}

function isPetRenderer(): boolean { return window.location.hash === ''; }
