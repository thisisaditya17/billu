import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../../shared/settingsTypes';
import type { CompanionState } from '../../shared/companionTypes';
import { localDateKey } from '../../shared/localDate';
import { celebrationMessage, specialDayNotice, upcomingSpecialDays } from '../../shared/specialDays';
import { companionService } from '../services/companionService';
import { speechBubbleService } from '../services/speechBubbleService';

/** Lets the daily hello wave finish before a special-day moment begins. */
export const SPECIAL_DAY_NOTICE_DELAY_MS = 2_500;
const MESSAGE_MS = 6_500;

type SpecialDayOptions = {
  settings: AppSettings;
  companion: CompanionState;
  /** Loaded, visible, awake, not focusing, and not showing an alert. */
  available: boolean;
  celebrate: () => void;
  headsUp: () => void;
};

/** Celebrates special days once on the day, with a quiet heads-up a week and a day before. */
export function useSpecialDays({ settings, companion, available, celebrate, headsUp }: SpecialDayOptions) {
  const [today, setToday] = useState(() => localDateKey(new Date()));
  const latest = useRef({ settings, celebrate, headsUp });
  latest.current = { settings, celebrate, headsUp };

  // Billu often runs for days; notice midnight, and re-check after waking or being shown again.
  useEffect(() => {
    const now = new Date();
    setToday(localDateKey(now));
    const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    const timer = setTimeout(() => setToday(localDateKey(new Date())), nextDay.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [today, available]);

  useEffect(() => {
    if (!available || companion.lastSpecialDayNotice === today) return;
    const notice = specialDayNotice(settings.specialDays, new Date());
    if (!notice) return;
    const timer = setTimeout(() => {
      if (notice.inDays === 0) latest.current.celebrate();
      else latest.current.headsUp();
      // Words the user wrote for the day itself appear even when everyday chatter is off.
      speechBubbleService.enqueue(notice.text, MESSAGE_MS, notice.inDays === 0);
      void companionService.update({ lastSpecialDayNotice: today }).catch(() => undefined);
    }, SPECIAL_DAY_NOTICE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [available, today, companion.lastSpecialDayNotice, settings.specialDays]);

  /** Replays today's celebration on request, for example from the menu. */
  const celebrateToday = useCallback(() => {
    const now = new Date();
    const due = upcomingSpecialDays(latest.current.settings.specialDays, now, 0);
    if (!due.length) return;
    latest.current.celebrate();
    for (const { day } of due.slice(0, 2)) speechBubbleService.enqueue(celebrationMessage(day, now), MESSAGE_MS, true);
  }, []);

  return { celebrateToday };
}
