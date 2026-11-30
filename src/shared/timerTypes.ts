export type TimerMode = 'idle' | 'focus' | 'shortBreak' | 'longBreak' | 'paused';
export type ActiveTimerMode = Exclude<TimerMode, 'idle' | 'paused'>;
export type TimerCommand = 'startFocus' | 'pause' | 'resume' | 'stop' | 'skip';

export type TimerSettings = {
  focusDurationSeconds: number;
  shortBreakDurationSeconds: number;
  longBreakDurationSeconds: number;
  longBreakInterval: number;
};

export type TimerPreferences = {
  showTimerBubble: boolean;
};

export type PersistedTimerState = {
  settings: TimerSettings;
  preferences: TimerPreferences;
  completedFocusSessions: number;
  runtime?: TimerRuntime;
  pendingCompletion?: TimerCompletion;
};

export type TimerRuntime = {
  mode: ActiveTimerMode;
  /** A missing deadline means the session is explicitly paused. */
  deadlineMs?: number;
  remainingSeconds: number;
  totalSeconds: number;
};

export type TimerCompletion = {
  id: string;
  completedMode: ActiveTimerMode;
  completedAt: number;
};

export type TimerMenuStatus = {
  mode: TimerMode;
  isRunning: boolean;
  canStartFocus: boolean;
  canPause: boolean;
  canResume: boolean;
  canStop: boolean;
  /** Main-process extras for the menus: the session underneath a pause, its time left, and the next focus length. */
  session?: ActiveTimerMode;
  remainingSeconds?: number;
  focusDurationSeconds?: number;
};

export type NotificationRequest = {
  title: string;
  body: string;
};

export type NotificationResult = {
  shown: boolean;
};

export const TIMER_DURATION_LIMITS_MINUTES = {
  focus: {
    min: 1,
    max: 180
  },
  shortBreak: {
    min: 1,
    max: 60
  }
} as const;

export const DEFAULT_TIMER_SETTINGS: TimerSettings = {
  focusDurationSeconds: 25 * 60,
  shortBreakDurationSeconds: 5 * 60,
  longBreakDurationSeconds: 15 * 60,
  longBreakInterval: 4
};

export const DEFAULT_TIMER_PREFERENCES: TimerPreferences = {
  showTimerBubble: true
};

export const DEFAULT_PERSISTED_TIMER_STATE: PersistedTimerState = {
  settings: DEFAULT_TIMER_SETTINGS,
  preferences: DEFAULT_TIMER_PREFERENCES,
  completedFocusSessions: 0
};
