import { APP_SETTINGS_LIMITS, DEFAULT_APP_SETTINGS, type AppSettings } from './settingsTypes.js';
import { isPetId } from './petTypes.js';
import { isSpecialDayList } from './specialDays.js';

export const APP_SETTINGS_VERSION = 5;

const isBoolean = (value: unknown): boolean => typeof value === 'boolean';
const oneOf = (...values: readonly string[]) => (value: unknown): boolean =>
  typeof value === 'string' && values.includes(value);
const isClockTime = (value: unknown): boolean => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const validators: Record<keyof AppSettings, (value: unknown) => boolean> = {
  petId: isPetId,
  petSize: (value) => typeof value === 'number' && Number.isInteger(value) &&
    value >= APP_SETTINGS_LIMITS.petSize.min && value <= APP_SETTINGS_LIMITS.petSize.max,
  animationSpeed: (value) => typeof value === 'number' && Number.isFinite(value) &&
    value >= APP_SETTINGS_LIMITS.animationSpeed.min && value <= APP_SETTINGS_LIMITS.animationSpeed.max,
  idleFrequency: oneOf('off', 'low', 'normal', 'high'),
  soundEnabled: isBoolean,
  alwaysOnTop: isBoolean,
  launchAtLogin: isBoolean,
  notificationsEnabled: isBoolean,
  theme: oneOf('system', 'light', 'dark'),
  hoverBehavior: oneOf('brief', 'continuous', 'off'),
  reducedMotion: isBoolean,
  pettingEnabled: isBoolean,
  greetingsEnabled: isBoolean,
  speechEnabled: isBoolean,
  focusRest: oneOf('idle', 'sleepy'),
  settleAfterDrag: isBoolean,
  greetingName: (value) => typeof value === 'string' && value.length <= 40 && !/[\u0000-\u001f\u007f]/.test(value),
  favoriteTrick: oneOf('wave', 'jump', 'spin'),
  bedtimeEnabled: isBoolean,
  bedtimeStart: isClockTime,
  bedtimeEnd: isClockTime,
  specialDays: isSpecialDayList,
  autoUpdate: isBoolean
};

export function isAppSettings(value: unknown): value is AppSettings {
  if (!isRecord(value)) return false;
  return Object.entries(validators).every(([key, validate]) => validate(value[key])) &&
    Object.keys(value).every((key) => Object.hasOwn(validators, key));
}

/** Preserve each valid preference independently when adding fields or repairing old data. */
export function migrateAppSettings(value: unknown): AppSettings {
  const source = isRecord(value) ? value : {};
  return Object.fromEntries(Object.entries(validators).map(([key, validate]) => [
    key,
    validate(source[key]) ? source[key] : DEFAULT_APP_SETTINGS[key as keyof AppSettings]
  ])) as AppSettings;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
