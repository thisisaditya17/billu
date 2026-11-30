import assert from 'node:assert/strict';
import test from 'node:test';
import { startFrameScheduler } from '../src/renderer/animation/frameScheduler';
import { fakeClock } from './animationClock';

test('a finite loop completes after full cycles including the last frame dwell', () => {
  const timer = fakeClock();
  const frames: number[] = [];
  let complete = 0;
  startFrameScheduler({ frames: 4, fps: 4, loop: true, maxCycles: 2, clock: timer.clock,
    onFrame: (frame) => frames.push(frame), onComplete: () => complete++ });
  timer.advance(1999);
  assert.equal(complete, 0);
  assert.deepEqual(frames, [0, 1, 2, 3, 0, 1, 2, 3]);
  timer.advance(1);
  assert.equal(complete, 1);
  assert.equal(timer.pending(), 0);
});

test('speed changes cycle duration, and delayed wakeups finish once', () => {
  const timer = fakeClock();
  let complete = 0;
  startFrameScheduler({ frames: 24, fps: 16, loop: false, speedMultiplier: 2, clock: timer.clock,
    onFrame: () => undefined, onComplete: () => complete++ });
  timer.advance(5000, true);
  assert.equal(complete, 1);
  assert.equal(timer.calls(), 1);
  assert.equal(timer.pending(), 0);
});

test('a paused scheduler stops all work and resumes its fractional position', () => {
  const timer = fakeClock();
  const frames: number[] = [];
  const options = { frames: 24, fps: 8, loop: true, clock: timer.clock, onFrame: (frame: number) => frames.push(frame) };
  const original = startFrameScheduler(options);
  timer.advance(300);
  original.stop();
  const progress = original.getProgress();
  assert.equal(progress, 2.4);
  assert.equal(timer.pending(), 0);
  timer.advance(60_000);
  assert.equal(original.getProgress(), 2.4);
  startFrameScheduler({ ...options, initialProgress: progress });
  assert.equal(frames.at(-1), 2);
  timer.advance(75);
  assert.equal(frames.at(-1), 3);
});

test('8 fps idle needs eight scheduled ticks per second instead of display refresh ticks', () => {
  const timer = fakeClock();
  const scheduler = startFrameScheduler({ frames: 24, fps: 8, loop: true, clock: timer.clock, onFrame: () => undefined });
  timer.advance(1000);
  assert.equal(timer.calls(), 8);
  scheduler.stop();
  assert.equal(timer.pending(), 0);
});

test('reduced motion does no looping cosmetic work but finite reactions still complete', () => {
  const timer = fakeClock();
  const frames: number[] = [];
  let complete = 0;
  startFrameScheduler({ frames: 24, fps: 16, loop: true, reducedMotion: true, clock: timer.clock,
    onFrame: (frame) => frames.push(frame) });
  assert.equal(timer.pending(), 0);
  startFrameScheduler({ frames: 24, fps: 16, loop: true, maxCycles: 1, reducedMotion: true, clock: timer.clock,
    onFrame: (frame) => frames.push(frame), onComplete: () => complete++ });
  assert.equal(timer.pending(), 1);
  timer.advance(1500);
  assert.equal(complete, 1);
  assert.deepEqual(frames, [0, 0]);
  assert.equal(timer.pending(), 0);
});
