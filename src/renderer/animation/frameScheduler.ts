export type FrameSchedulerOptions = {
  frames: number;
  fps: number;
  loop: boolean;
  speedMultiplier?: number;
  onFrame: (frameIndex: number) => void;
  onComplete?: () => void;
};

export type FrameScheduler = {
  stop: () => void;
};

export function startFrameScheduler(options: FrameSchedulerOptions): FrameScheduler {
  let animationFrameId = 0;
  let stopped = false;
  let currentFrame = 0;
  let previousTime = performance.now();
  const speedMultiplier = Math.max(options.speedMultiplier ?? 1, 0.1);
  const frameDuration = 1000 / Math.max(options.fps * speedMultiplier, 1);

  options.onFrame(0);

  const tick = (time: number) => {
    if (stopped) {
      return;
    }

    const elapsed = time - previousTime;

    if (elapsed >= frameDuration) {
      const framesToAdvance = Math.floor(elapsed / frameDuration);
      previousTime += framesToAdvance * frameDuration;
      currentFrame = getNextFrame(currentFrame, framesToAdvance, options);
      options.onFrame(currentFrame);

      if (!options.loop && currentFrame >= options.frames - 1) {
        stopped = true;
        options.onComplete?.();
        return;
      }
    }

    animationFrameId = requestAnimationFrame(tick);
  };

  animationFrameId = requestAnimationFrame(tick);

  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(animationFrameId);
    }
  };
}

function getNextFrame(currentFrame: number, framesToAdvance: number, options: FrameSchedulerOptions): number {
  const frameCount = Math.max(options.frames, 1);

  if (options.loop) {
    return (currentFrame + framesToAdvance) % frameCount;
  }

  return Math.min(currentFrame + framesToAdvance, frameCount - 1);
}
