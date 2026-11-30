import { isLocalDateKey } from './localDate.js';

export type SpecialDayKind = 'anniversary' | 'birthday' | 'other';

/** A yearly date worth celebrating. `date` keeps its original year so anniversaries can count up. */
export type SpecialDay = {
  id: string;
  kind: SpecialDayKind;
  title: string;
  date: string;
  message: string;
};

export type UpcomingSpecialDay = { day: SpecialDay; inDays: number };

export type SpecialDayNotice = { day: SpecialDay; inDays: number; text: string };

export const SPECIAL_DAY_LIMITS = { count: 24, title: 40, message: 90 } as const;
export const SPECIAL_DAY_KINDS: readonly SpecialDayKind[] = ['anniversary', 'birthday', 'other'];
/** Days ahead that earn a gentle heads-up in a speech bubble. */
export const SPECIAL_DAY_HEADS_UP_DAYS: readonly number[] = [7, 1];
const EMOJI: Record<SpecialDayKind, string> = { anniversary: '💕', birthday: '🎂', other: '✨' };
const DAY_MS = 86_400_000;

const isText = (value: unknown, min: number, max: number): value is string =>
  typeof value === 'string' && value.length >= min && value.length <= max && value.trim() === value &&
  !/[\u0000-\u001f\u007f]/.test(value);

export function isSpecialDay(value: unknown): value is SpecialDay {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const day = value as Record<string, unknown>;
  return isText(day.id, 1, 64) && typeof day.kind === 'string' && SPECIAL_DAY_KINDS.includes(day.kind as SpecialDayKind) &&
    isText(day.title, 1, SPECIAL_DAY_LIMITS.title) && isText(day.message, 0, SPECIAL_DAY_LIMITS.message) &&
    isLocalDateKey(day.date) && Object.keys(day).every((key) => ['id', 'kind', 'title', 'date', 'message'].includes(key));
}

export function isSpecialDayList(value: unknown): value is SpecialDay[] {
  return Array.isArray(value) && value.length <= SPECIAL_DAY_LIMITS.count && value.every(isSpecialDay) &&
    new Set(value.map((day) => day.id)).size === value.length;
}

/** This year's local date for a yearly day. 29 February falls back to the 28th in other years. */
export function occurrenceIn(day: SpecialDay, year: number): Date {
  const [, month, date] = day.date.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return new Date(year, month - 1, Math.min(date, lastDay));
}

/** Whole local days until the next occurrence: 0 today, 1 tomorrow, up to 365. */
export function daysUntil(day: SpecialDay, now: Date): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = occurrenceIn(day, today.getFullYear());
  if (next < today) next = occurrenceIn(day, today.getFullYear() + 1);
  // Round so a daylight-saving change between the two midnights cannot shift the count.
  return Math.round((next.getTime() - today.getTime()) / DAY_MS);
}

export function upcomingSpecialDays(days: readonly SpecialDay[], now: Date, withinDays = 30): UpcomingSpecialDay[] {
  return days.map((day) => ({ day, inDays: daysUntil(day, now) }))
    .filter((item) => item.inDays <= withinDays)
    .sort((a, b) => a.inDays - b.inDays || a.day.title.localeCompare(b.day.title));
}

/** Years since the original date at the next occurrence, when that count is meaningful. */
export function yearsAt(day: SpecialDay, now: Date): number | undefined {
  const inDays = daysUntil(day, now);
  const occurrence = new Date(now.getFullYear(), now.getMonth(), now.getDate() + inDays);
  const years = occurrence.getFullYear() - Number(day.date.slice(0, 4));
  return years > 0 ? years : undefined;
}

export function specialDayEmoji(day: SpecialDay): string {
  return EMOJI[day.kind];
}

export function specialDayName(day: SpecialDay): string {
  return day.kind === 'birthday' ? `${day.title}’s birthday` : day.title;
}

export function celebrationMessage(day: SpecialDay, now: Date): string {
  if (day.message) return day.message;
  if (day.kind === 'birthday') return `Happy birthday, ${day.title}! 🎂`;
  if (day.kind === 'other') return `Today is ${day.title}! ✨`;
  const years = yearsAt(day, now);
  return years ? `Happy anniversary! ${years} ${years === 1 ? 'year' : 'years'} together 💕` : 'Happy anniversary! 💕';
}

export function countdownText(inDays: number): string {
  return inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : `in ${inDays} days`;
}

/** The one thing worth saying today: a celebration first, otherwise the nearest heads-up. */
export function specialDayNotice(days: readonly SpecialDay[], now: Date): SpecialDayNotice | undefined {
  const due = upcomingSpecialDays(days, now, Math.max(...SPECIAL_DAY_HEADS_UP_DAYS))
    .filter((item) => item.inDays === 0 || SPECIAL_DAY_HEADS_UP_DAYS.includes(item.inDays));
  const first = due[0];
  if (!first) return undefined;
  if (first.inDays === 0) return { ...first, text: celebrationMessage(first.day, now) };
  const when = first.inDays === 1 ? 'tomorrow' : 'in a week';
  return { ...first, text: `Psst… ${specialDayName(first.day)} is ${when} ${first.day.kind === 'birthday' ? '🎁' : specialDayEmoji(first.day)}` };
}
