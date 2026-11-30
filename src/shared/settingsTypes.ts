import type { PetId } from './petTypes.js';
import type { SpecialDay } from './specialDays.js';

export type ThemePreference = 'system' | 'light' | 'dark';
export type IdleFrequency = 'off' | 'low' | 'normal' | 'high';
export type HoverBehavior = 'brief' | 'continuous' | 'off';
export type FavoriteTrick = 'wave' | 'jump' | 'spin';

export type AppSettings = {
  petId: PetId;
  petSize: number;
  animationSpeed: number;
  idleFrequency: IdleFrequency;
  soundEnabled: boolean;
  alwaysOnTop: boolean;
  launchAtLogin: boolean;
  notificationsEnabled: boolean;
  theme: ThemePreference;
  hoverBehavior: HoverBehavior;
  reducedMotion: boolean;
  pettingEnabled: boolean;
  greetingsEnabled: boolean;
  speechEnabled: boolean;
  focusRest: 'idle' | 'sleepy';
  settleAfterDrag: boolean;
  greetingName: string;
  favoriteTrick: FavoriteTrick;
  bedtimeEnabled: boolean;
  bedtimeStart: string;
  bedtimeEnd: string;
  specialDays: SpecialDay[];
  autoUpdate: boolean;
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  petId: 'billu',
  petSize: 256,
  animationSpeed: 1,
  idleFrequency: 'normal',
  soundEnabled: false,
  alwaysOnTop: true,
  launchAtLogin: false,
  notificationsEnabled: true,
  theme: 'system',
  hoverBehavior: 'brief',
  reducedMotion: false,
  pettingEnabled: false,
  greetingsEnabled: true,
  speechEnabled: true,
  focusRest: 'sleepy',
  settleAfterDrag: false,
  greetingName: '',
  favoriteTrick: 'wave',
  bedtimeEnabled: false,
  bedtimeStart: '22:00',
  bedtimeEnd: '07:00',
  specialDays: [],
  autoUpdate: true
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
