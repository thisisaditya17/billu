import {
  DEFAULT_PERSISTED_TIMER_STATE,
  type ActiveTimerMode,
  type PersistedTimerState,
  type TimerCommand,
  type TimerMenuStatus,
  type TimerMode,
  type TimerSettings
} from '../../shared/timerTypes';
import { loadPersistedTimerState, savePersistedTimerState, updateTimerMenuStatus } from '../store/appStore';

const ENABLE_LONG_BREAKS = false;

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
  | { type: 'focusCompleted'; completedFocusSessions: number; nextBreakMode: Extract<ActiveTimerMode, 'shortBreak' | 'longBreak'> }
  | { type: 'breakCompleted'; completedBreakMode: Extract<ActiveTimerMode, 'shortBreak' | 'longBreak'> }
  | { type: 'timerStopped' };

type TimerListener = () => void;
type TimerEventListener = (event: TimerEvent) => void;

class TimerService {
  private deadlineMs = 0;
  private eventListeners = new Set<TimerEventListener>();
  private initialized?: Promise<void>;
  private listeners = new Set<TimerListener>();
  private pausedMode?: ActiveTimerMode;
  private persistedState: PersistedTimerState = DEFAULT_PERSISTED_TIMER_STATE;
  private snapshot: TimerSnapshot = createInitialSnapshot(DEFAULT_PERSISTED_TIMER_STATE);
  private tickerId?: number;

  getSnapshot(): TimerSnapshot {
    return this.snapshot;
  }

  initialize(): Promise<void> {
    if (!this.initialized) {
      this.initialized = this.loadPersistedState();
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

  handleCommand(command: TimerCommand): void {
    void this.initialize().then(() => this.applyCommand(command));
  }

  private applyCommand(command: TimerCommand): void {
    if (command === 'startFocus') {
      this.startFocus();
    } else if (command === 'pause') {
      this.pause();
    } else if (command === 'resume') {
      this.resume();
    } else if (command === 'stop') {
      this.stop();
    } else if (command === 'skip') {
      this.skip();
    }
  }

  startFocus(): void {
    this.startSession('focus', this.snapshot.settings.focusDurationSeconds);
    this.emitEvent({ type: 'focusStarted' });
  }

  pause(): void {
    if (!this.snapshot.isRunning || !this.snapshot.activeMode) {
      return;
    }

    this.pausedMode = this.snapshot.activeMode;
    this.stopTicker();
    this.setSnapshot({
      mode: 'paused',
      activeMode: this.pausedMode,
      isRunning: false,
      remainingSeconds: this.getRemainingSeconds()
    });
  }

  resume(): void {
    if (this.snapshot.mode !== 'paused' || !this.pausedMode) {
      return;
    }

    this.startSession(this.pausedMode, this.snapshot.remainingSeconds);
  }

  stop(): void {
    this.stopTicker();
    this.pausedMode = undefined;
    this.setSnapshot({
      mode: 'idle',
      activeMode: undefined,
      isRunning: false,
      remainingSeconds: this.snapshot.settings.focusDurationSeconds,
      totalSeconds: this.snapshot.settings.focusDurationSeconds
    });
    this.emitEvent({ type: 'timerStopped' });
  }

  skip(): void {
    if (this.snapshot.activeMode) {
      this.completeCurrentSession(this.snapshot.activeMode);
    }
  }

  private async loadPersistedState(): Promise<void> {
    this.persistedState = await loadPersistedTimerState();
    this.setSnapshot({
      settings: this.persistedState.settings,
      completedFocusSessions: this.persistedState.completedFocusSessions,
      showTimerBubble: this.persistedState.preferences.showTimerBubble,
      remainingSeconds: this.persistedState.settings.focusDurationSeconds,
      totalSeconds: this.persistedState.settings.focusDurationSeconds
    });
  }

  private startSession(mode: ActiveTimerMode, durationSeconds: number): void {
    this.stopTicker();
    this.pausedMode = undefined;
    this.deadlineMs = Date.now() + durationSeconds * 1000;
    this.setSnapshot({
      mode,
      activeMode: mode,
      isRunning: true,
      remainingSeconds: durationSeconds,
      totalSeconds: durationSeconds
    });
    this.startTicker();
  }

  private startTicker(): void {
    this.tickerId = window.setInterval(() => this.tick(), 250);
  }

  private stopTicker(): void {
    if (this.tickerId) {
      window.clearInterval(this.tickerId);
      this.tickerId = undefined;
    }
  }

  private tick(): void {
    const remainingSeconds = this.getRemainingSeconds();

    if (remainingSeconds <= 0 && this.snapshot.activeMode) {
      this.completeCurrentSession(this.snapshot.activeMode);
      return;
    }

    if (remainingSeconds !== this.snapshot.remainingSeconds) {
      this.setSnapshot({ remainingSeconds });
    }
  }

  private completeCurrentSession(completedMode: ActiveTimerMode): void {
    this.stopTicker();

    if (completedMode === 'focus') {
      const completedFocusSessions = this.snapshot.completedFocusSessions + 1;
      const nextBreakMode = getNextBreakMode(completedFocusSessions, this.snapshot.settings);
      const nextBreakDuration = getDurationForMode(nextBreakMode, this.snapshot.settings);

      this.persistTimerState(completedFocusSessions);
      this.emitEvent({ type: 'focusCompleted', completedFocusSessions, nextBreakMode });
      this.startSession(nextBreakMode, nextBreakDuration);
      return;
    }

    this.emitEvent({ type: 'breakCompleted', completedBreakMode: completedMode });
    this.setSnapshot({
      mode: 'idle',
      activeMode: undefined,
      isRunning: false,
      remainingSeconds: this.snapshot.settings.focusDurationSeconds,
      totalSeconds: this.snapshot.settings.focusDurationSeconds
    });
  }

  private getRemainingSeconds(): number {
    return Math.max(0, Math.ceil((this.deadlineMs - Date.now()) / 1000));
  }

  private persistTimerState(completedFocusSessions: number): void {
    this.persistedState = {
      settings: this.snapshot.settings,
      preferences: {
        showTimerBubble: this.snapshot.showTimerBubble
      },
      completedFocusSessions
    };

    void savePersistedTimerState(this.persistedState);
    this.setSnapshot({ completedFocusSessions });
  }

  private setSnapshot(nextSnapshot: Partial<TimerSnapshot>): void {
    this.snapshot = {
      ...this.snapshot,
      ...nextSnapshot,
      revision: this.snapshot.revision + 1
    };
    this.emit();
  }

  private emit(): void {
    void updateTimerMenuStatus(getTimerMenuStatus(this.snapshot));

    for (const listener of this.listeners) {
      listener();
    }
  }

  private emitEvent(event: TimerEvent): void {
    for (const listener of this.eventListeners) {
      listener(event);
    }
  }
}

export const timerService = new TimerService();

export function getTimerMenuStatus(snapshot: TimerSnapshot): TimerMenuStatus {
  return {
    mode: snapshot.mode,
    isRunning: snapshot.isRunning,
    canStartFocus: snapshot.mode === 'idle',
    canPause: snapshot.isRunning,
    canResume: snapshot.mode === 'paused',
    canStop: snapshot.mode !== 'idle'
  };
}

function createInitialSnapshot(persistedState: PersistedTimerState): TimerSnapshot {
  return {
    mode: 'idle',
    remainingSeconds: persistedState.settings.focusDurationSeconds,
    totalSeconds: persistedState.settings.focusDurationSeconds,
    isRunning: false,
    settings: persistedState.settings,
    completedFocusSessions: persistedState.completedFocusSessions,
    showTimerBubble: persistedState.preferences.showTimerBubble,
    revision: 0
  };
}

function getNextBreakMode(
  completedFocusSessions: number,
  settings: TimerSettings
): Extract<ActiveTimerMode, 'shortBreak' | 'longBreak'> {
  if (ENABLE_LONG_BREAKS && completedFocusSessions % settings.longBreakInterval === 0) {
    return 'longBreak';
  }

  return 'shortBreak';
}

function getDurationForMode(mode: ActiveTimerMode, settings: TimerSettings): number {
  if (mode === 'focus') {
    return settings.focusDurationSeconds;
  }

  return mode === 'longBreak' ? settings.longBreakDurationSeconds : settings.shortBreakDurationSeconds;
}
