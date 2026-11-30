import assert from 'node:assert/strict';
import test from 'node:test';
import { getPreloadAnimations } from '../src/renderer/animation/animationRegistry';
import { startFrameScheduler } from '../src/renderer/animation/frameScheduler';
import { createFrameTimeline } from '../src/renderer/animation/frameTimeline';
import { fakeClock } from './animationClock';

test('every animation for both cats completes a full cycle at both supported speed limits', () => {
  for (const petId of ['billu', 'billy'] as const) for (const animation of getPreloadAnimations(petId)) {
    for (const speedMultiplier of [0.5, 1.5]) {
      const timer = fakeClock();
      const frames: number[] = [];
      let completions = 0;
      const duration = createFrameTimeline(animation.frames, animation.fps, animation.frameDurationsMs).cycleDuration / speedMultiplier;
      startFrameScheduler({ ...animation, speedMultiplier, maxCycles: 1, clock: timer.clock,
        onFrame: (frame) => frames.push(frame), onComplete: () => completions++ });
      timer.advance(Math.ceil(duration) - 1);
      assert.equal(completions, 0, `${petId} ${animation.appState} retains its final dwell at ${speedMultiplier}×`);
      timer.advance(2);
      assert.equal(completions, 1, `${petId} ${animation.appState} completes at ${speedMultiplier}×`);
      assert.ok(frames.every((frame) => Number.isInteger(frame) && frame >= 0 && frame < animation.frames));
      assert.equal(frames.at(-1), animation.frames - 1);
      assert.equal(timer.pending(), 0);
    }
  }
});

test('speed changes after hiding preserve fractional progress for every animation and reduced-motion mode', () => {
  for (const petId of ['billu', 'billy'] as const) for (const animation of getPreloadAnimations(petId)) {
    for (const reducedMotion of [false, true]) {
      const timer = fakeClock();
      const timeline = createFrameTimeline(animation.frames, animation.fps, animation.frameDurationsMs);
      let completions = 0;
      const frames: number[] = [];
      const options = { ...animation, maxCycles: 1, reducedMotion, clock: timer.clock,
        onFrame: (frame: number) => frames.push(frame), onComplete: () => completions++ };
      const first = startFrameScheduler({ ...options, speedMultiplier: 0.5 });
      timer.advance(timeline.cycleDuration / 2);
      first.stop();
      const progress = first.getProgress();
      timer.advance(60_000);
      assert.equal(first.getProgress(), progress);
      assert.equal(timer.pending(), 0);
      startFrameScheduler({ ...options, initialProgress: progress, speedMultiplier: 1.5 });
      const remaining = (timeline.cycleDuration - timeline.elapsedAtProgress(progress)) / 1.5;
      timer.advance(Math.ceil(remaining) + 1);
      assert.equal(completions, 1, `${petId} ${animation.appState} resumes and completes`);
      assert.equal(timer.pending(), 0);
      if (reducedMotion) assert.ok(frames.every((frame) => frame === 0));
    }
  }
});
