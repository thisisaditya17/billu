import type { SpriteAnimation } from './animationRegistry';
import { createFrameTimeline } from './frameTimeline';

/** Start only once artwork is decoded, using the same fractional clock as its sprite frames. */
export function startSpriteMotion(
  element: HTMLDivElement, definition: SpriteAnimation, progress: number,
  maxCycles: number | undefined, speed: number
): Animation | undefined {
  if (!definition.motion) return;
  const timeline = createFrameTimeline(definition.frames, definition.fps, definition.frameDurationsMs);
  const motion = element.animate(definition.motion.keyframes, {
    duration: definition.motion.durationMs,
    iterations: maxCycles ?? (definition.loop ? Infinity : 1),
    fill: 'both'
  });
  motion.currentTime = timeline.elapsedAtProgress(progress) * definition.motion.durationMs / timeline.cycleDuration;
  motion.playbackRate = speed;
  return motion;
}
