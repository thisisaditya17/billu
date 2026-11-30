import assert from 'node:assert/strict';
import test from 'node:test';
import { getAnimationDefinition, type SpriteAnimation } from '../src/renderer/animation/animationRegistry';
import { startFrameScheduler } from '../src/renderer/animation/frameScheduler';
import { startSpriteMotion } from '../src/renderer/animation/spriteMotion';
import { fakeClock } from './animationClock';

function motionTarget() {
  const motion = { currentTime: null as number | null, playbackRate: 1 };
  let starts = 0;
  const element = { animate: () => { starts++; return motion; } } as unknown as HTMLDivElement;
  return { element, motion, starts: () => starts };
}

function variableClip(): SpriteAnimation {
  return {
    ...getAnimationDefinition('wave', 'billy')!,
    frames: 3, fps: 10, frameDurationsMs: [40, 120, 80],
    motion: { durationMs: 1200, keyframes: [{ transform: 'translateY(0)' }, { transform: 'translateY(-10px)' }] }
  };
}

test('motion resumes partway through a still-pose reaction instead of replaying the hop', () => {
  const target = motionTarget();
  const clip = getAnimationDefinition('jump', 'billy')!;
  assert.equal(clip.frames, 1);
  startSpriteMotion(target.element, clip, 0.35, 1, 1);
  assert.equal(target.motion.currentTime, clip.motion!.durationMs * 0.35);
  assert.equal(target.starts(), 1);
});

test('variable GIF dwell times determine transform position independently of playback speed', () => {
  const target = motionTarget();
  startSpriteMotion(target.element, variableClip(), 1.5, 2, 1.5);
  // Frame 0 lasted 40 ms; halfway through frame 1 adds 60 ms out of a 240 ms cycle.
  assert.equal(target.motion.currentTime, 500);
  assert.equal(target.motion.playbackRate, 1.5);
  startSpriteMotion(target.element, variableClip(), 4.5, 2, 0.5);
  assert.equal(target.motion.currentTime, 1700);
  assert.equal(target.motion.playbackRate, 0.5);
});

test('restoring motion after reduced motion seeks to the scheduler’s elapsed reaction time', () => {
  const timer = fakeClock();
  const clip = variableClip();
  const scheduler = startFrameScheduler({ ...clip, maxCycles: 1, reducedMotion: true,
    clock: timer.clock, onFrame: () => undefined });
  timer.advance(100);
  scheduler.stop();
  const target = motionTarget();
  startSpriteMotion(target.element, clip, scheduler.getProgress(), 1, 1);
  assert.equal(target.motion.currentTime, 500);
  assert.equal(timer.pending(), 0);
});

test('artwork without a derived motion never starts a compositor animation', () => {
  const target = motionTarget();
  assert.equal(startSpriteMotion(target.element, getAnimationDefinition('idle', 'billu')!, 2.4, undefined, 1), undefined);
  assert.equal(target.starts(), 0);
});
