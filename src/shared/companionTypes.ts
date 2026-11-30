import { isLocalDateKey } from './localDate.js';

export type InteractionCommand = 'nuzzle' | 'peek' | 'scoot' | 'boop';

export type PetCommand = InteractionCommand | 'pet' | 'wave' | 'jump' | 'spin' | 'happy' | 'dance' | 'surprise' | 'routine' | 'nap' | 'wake' | 'specialDay';

export type CompanionState = {
  manualNap: boolean;
  lastGreetingDate?: string;
  /** The local day Billu last celebrated or gave a heads-up about a special day. */
  lastSpecialDayNotice?: string;
  awakeUntil?: number;
};

export type PetLifecycleState = {
  visible: boolean;
  suspended: boolean;
};

export const DEFAULT_COMPANION_STATE: CompanionState = { manualNap: false };

export function isCompanionState(value: unknown): value is CompanionState {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const state = value as Partial<CompanionState>;
  return typeof state.manualNap === 'boolean' &&
    (state.lastGreetingDate === undefined || isLocalDateKey(state.lastGreetingDate)) &&
    (state.lastSpecialDayNotice === undefined || isLocalDateKey(state.lastSpecialDayNotice)) &&
    (state.awakeUntil === undefined || (typeof state.awakeUntil === 'number' && Number.isFinite(state.awakeUntil) &&
      state.awakeUntil >= 0 && state.awakeUntil <= 8.64e15)) &&
    Object.keys(state).every((key) => COMPANION_KEYS.includes(key));
}

const COMPANION_KEYS: readonly string[] = ['manualNap', 'lastGreetingDate', 'lastSpecialDayNotice', 'awakeUntil'];
