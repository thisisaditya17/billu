import type { AppSettings } from '../../shared/settingsTypes';
import type { CompanionState } from '../../shared/companionTypes';

export const PETTING_COOLDOWN_MS = 10_000;
export const HOVER_INTENT_MS = 180;

export { localDateKey } from '../../shared/localDate';

export function isBedtime(settings: AppSettings, now: Date): boolean {
  if (!settings.bedtimeEnabled || settings.bedtimeStart === settings.bedtimeEnd) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  const start = timeMinutes(settings.bedtimeStart);
  const end = timeMinutes(settings.bedtimeEnd);
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export function nextBedtimeBoundary(settings: AppSettings, now: Date): number | undefined {
  if (!settings.bedtimeEnabled || settings.bedtimeStart === settings.bedtimeEnd) return undefined;
  return Math.min(...[settings.bedtimeStart, settings.bedtimeEnd].map((time) => {
    const next = new Date(now);
    const hours = Math.floor(timeMinutes(time) / 60), minutes = timeMinutes(time) % 60;
    next.setHours(hours, minutes, 0, 0);
    if (next.getTime() <= now.getTime()) {
      next.setDate(next.getDate() + 1);
      // A nonexistent time can normalize forward on a DST day; tomorrow keeps the configured clock time.
      next.setHours(hours, minutes, 0, 0);
    }
    return next.getTime();
  }));
}

export function isNapping(settings: AppSettings, companion: CompanionState, now: Date): boolean {
  return companion.manualNap || (isBedtime(settings, now) && (companion.awakeUntil ?? 0) <= now.getTime());
}

export function nextNapBoundary(settings: AppSettings, companion: CompanionState, now: Date): number | undefined {
  const bedtimeBoundary = nextBedtimeBoundary(settings, now);
  const override = companion.awakeUntil;
  if (!companion.manualNap && isBedtime(settings, now) && override !== undefined && override > now.getTime()) {
    return Math.min(bedtimeBoundary ?? Infinity, override);
  }
  return bedtimeBoundary;
}

export function restingState(focusing: boolean, napping: boolean, settings: AppSettings, continuousHover = false): 'idle' | 'sleepy' | 'dance' {
  return napping ? 'sleepy' : focusing ? settings.focusRest : continuousHover && settings.hoverBehavior === 'continuous' ? 'dance' : 'idle';
}

export function chooseTrick(previous: string | undefined, preferred: string, random = Math.random): 'wave' | 'jump' | 'spin' {
  return choosePlayReaction(previous, preferred, ['wave', 'jump', 'spin'], random);
}

export function choosePlayReaction<State extends string>(previous: string | undefined, preferred: string,
  available: readonly [State, ...State[]], random = Math.random): State {
  const alternatives = available.filter((state) => state !== previous);
  const choices = alternatives.length ? alternatives : available;
  const weighted = [...choices, ...choices.filter((state) => state === preferred)];
  return weighted[Math.min(weighted.length - 1, Math.max(0, Math.floor(random() * weighted.length)))];
}

function timeMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}
