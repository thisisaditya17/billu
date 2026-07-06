export type ThemePreference = 'system' | 'light' | 'dark';
export type IdleFrequency = 'off' | 'low' | 'normal' | 'high';

export type AppSettings = {
  petSize: number;
  animationSpeed: number;
  idleFrequency: IdleFrequency;
  soundEnabled: boolean;
  alwaysOnTop: boolean;
  launchAtLogin: boolean;
  notificationsEnabled: boolean;
  theme: ThemePreference;
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  petSize: 256,
  animationSpeed: 1,
  idleFrequency: 'normal',
  soundEnabled: false,
  alwaysOnTop: true,
  launchAtLogin: false,
  notificationsEnabled: true,
  theme: 'system'
};

export const APP_SETTINGS_LIMITS = {
  petSize: {
    min: 160,
    max: 320
  },
  animationSpeed: {
    min: 0.5,
    max: 1.5
  }
} as const;
