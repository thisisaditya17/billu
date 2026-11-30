export type FrameClock = {
  now: () => number;
  schedule: (callback: () => void, delayMs: number) => number;
  cancel: (id: number) => void;
};

export type FrameSchedulerOptions = {
  frames: number;
  fps: number;
  frameDurationsMs?: readonly number[];
  loop: boolean;
  maxCycles?: number;
  speedMultiplier?: number;
  initialProgress?: number;
  reducedMotion?: boolean;
  clock?: FrameClock;
  onFrame: (frameIndex: number) => void;
  onComplete?: () => void;
};

export type FrameScheduler = {
  stop: () => void;
  getProgress: () => number;
};

const browserClock: FrameClock = {
  now: () => performance.now(),
  schedule: (callback, delay) => window.setTimeout(callback, delay),
  cancel: (id) => window.clearTimeout(id)
};

/** Schedule only when a sprite frame is due, preserving elapsed time after delayed ticks. */
export function startFrameScheduler(options: FrameSchedulerOptions): FrameScheduler {
  const clock = options.clock ?? browserClock;
  const { frames, cycleDuration, elapsedAtProgress, progressAtElapsed } = createFrameTimeline(options.frames, options.fps, options.frameDurationsMs);
  const speed = positive(options.speedMultiplier, 1);
  const cycles = options.maxCycles === undefined ? (options.loop ? Infinity : 1) : positive(options.maxCycles, 1);
  const totalFrames = frames * cycles;
  const initial = Math.max(0, options.initialProgress ?? 0);
  const initialElapsed = elapsedAtProgress(initial);
  const totalDuration = cycleDuration * cycles;
  const startedAt = clock.now();
  let stopped = false;
  let timer: number | undefined;
  let frozenProgress = initial;
  let lastFrame = -1;

  const getProgress = () => {
    if (stopped) return frozenProgress;
    const elapsed = Math.min(initialElapsed + Math.max(0, clock.now() - startedAt) * speed, totalDuration);
    if (elapsed >= totalDuration) return totalFrames;
    return progressAtElapsed(elapsed);
  };

  const tick = () => {
    if (stopped) return;
    const progress = getProgress();
    const complete = progress >= totalFrames;
    const frame = options.reducedMotion ? 0 : (complete ? frames - 1 : Math.floor(progress) % frames);
    if (lastFrame !== frame) {
      lastFrame = frame;
      options.onFrame(frame);
    }
    if (complete) {
      frozenProgress = totalFrames;
      stopped = true;
      options.onComplete?.();
      return;
    }
    // A static endless pose needs no cosmetic wakeups. Bounded reactions still finish.
    const staticPose = options.reducedMotion || frames === 1;
    if (staticPose && !Number.isFinite(totalFrames)) return;
    const nextProgress = staticPose ? totalFrames : Math.floor(progress) + 1;
    const remainingMs = (elapsedAtProgress(nextProgress) - elapsedAtProgress(progress)) / speed;
    timer = clock.schedule(tick, Math.max(1, Math.ceil(remainingMs - 1e-7)));
  };

  // Defer completion when resuming a finished clip so owners receive the scheduler first.
  if (initial >= totalFrames) timer = clock.schedule(tick, 0);
  else tick();

  return {
    getProgress,
    stop: () => {
      frozenProgress = getProgress();
      stopped = true;
      if (timer !== undefined) clock.cancel(timer);
    }
  };
}

function positive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}
import { createFrameTimeline } from './frameTimeline';
