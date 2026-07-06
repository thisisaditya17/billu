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
};

export type TimerMenuStatus = {
  mode: TimerMode;
  isRunning: boolean;
  canStartFocus: boolean;
  canPause: boolean;
  canResume: boolean;
  canStop: boolean;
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
