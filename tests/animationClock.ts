import type { FrameClock } from '../src/renderer/animation/frameScheduler';

export function fakeClock() {
  let now = 0;
  let nextId = 0;
  let calls = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const clock: FrameClock = {
    now: () => now,
    schedule: (callback, delayMs) => {
      const id = ++nextId;
      timers.set(id, { at: now + delayMs, callback });
      return id;
    },
    cancel: (id) => { timers.delete(id); }
  };
  const advance = (duration: number, delayed = false) => {
    const end = now + duration;
    for (;;) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      now = delayed ? end : next[1].at;
      timers.delete(next[0]);
      calls += 1;
      next[1].callback();
    }
    now = end;
  };
  return { clock, advance, pending: () => timers.size, calls: () => calls };
}
