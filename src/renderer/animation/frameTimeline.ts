/** Shared sprite/transform clock, including GIFs whose frames have different dwell times. */
export function createFrameTimeline(frameCount: number, fps: number, frameDurationsMs?: readonly number[]) {
  const frames = Math.max(1, Math.floor(positive(frameCount, 1)));
  const frameDuration = 1000 / positive(fps, 1);
  const durations = Array.from({ length: frames }, (_, index) => positive(frameDurationsMs?.[index], frameDuration));
  const offsets = [0];
  for (const duration of durations) offsets.push(offsets[offsets.length - 1] + duration);
  const cycleDuration = offsets[frames];
  const elapsedAtProgress = (progress: number): number => {
    const cycle = Math.floor(progress / frames);
    const frame = Math.floor(progress % frames);
    return cycle * cycleDuration + offsets[frame] + (progress % 1) * durations[frame];
  };
  const progressAtElapsed = (elapsed: number): number => {
    const cycle = Math.floor(elapsed / cycleDuration);
    const withinCycle = elapsed - cycle * cycleDuration;
    const frame = durations.findIndex((_, index) => withinCycle < offsets[index + 1]);
    return cycle * frames + frame + (withinCycle - offsets[frame]) / durations[frame];
  };
  return { frames, cycleDuration, elapsedAtProgress, progressAtElapsed };
}

function positive(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}
