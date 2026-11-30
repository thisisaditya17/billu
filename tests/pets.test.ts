import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';
import { isAppSettings, migrateAppSettings } from '../src/shared/settingsValidation';
import { AnimationStateMachine } from '../src/renderer/animation/animationStateMachine';
import { getAnimationDefinition, getPreloadAnimations, PRELOAD_ANIMATION_STATES } from '../src/renderer/animation/animationRegistry';
import { startFrameScheduler } from '../src/renderer/animation/frameScheduler';
import { fakeClock } from './animationClock';

test('existing preferences retain Billu and invalid cat choices cannot erase valid settings', () => {
  const { petId, ...legacy } = DEFAULT_APP_SETTINGS;
  assert.equal(petId, 'billu');
  assert.equal(migrateAppSettings(legacy).petId, 'billu');
  const migrated = migrateAppSettings({ ...legacy, petId: 'unknown-cat', petSize: 192, theme: 'dark' });
  assert.equal(migrated.petId, 'billu');
  assert.equal(migrated.petSize, 192);
  assert.equal(migrated.theme, 'dark');
  const billy = { ...DEFAULT_APP_SETTINGS, petId: 'billy' as const };
  assert.deepEqual(migrateAppSettings(billy), billy);
  assert.equal(isAppSettings(billy), true);
  assert.equal(isAppSettings({ ...billy, petId: 'unknown-cat' }), false);
});

test('both cats provide every behavior without sharing sprite asset URLs', () => {
  const billu = getPreloadAnimations('billu');
  const billy = getPreloadAnimations('billy');
  assert.deepEqual(billu.map((animation) => animation.appState), PRELOAD_ANIMATION_STATES);
  assert.deepEqual(billy.map((animation) => animation.appState), PRELOAD_ANIMATION_STATES);
  const billuAssets = new Set(billu.map((animation) => animation.spriteUrl));
  for (const animation of billy) {
    assert.equal(billuAssets.has(animation.spriteUrl), false);
    assert.ok(animation.frames > 0 && animation.frames <= animation.columns * animation.rows);
    assert.ok(animation.frameWidth > 0 && animation.frameHeight > 0);
    if (animation.frameDurationsMs) {
      assert.equal(animation.frameDurationsMs.length, animation.frames);
      assert.ok(animation.frameDurationsMs.every((duration) => duration > 0));
    }
  }
  assert.equal(getAnimationDefinition('happy')?.spriteState, 'happy');
  assert.equal(getAnimationDefinition('happy')?.frames, 24);
  assert.equal(getAnimationDefinition('dance')?.spriteState, 'dance_smooth_24fps');
});

test('changing cats cancels the old routine and preserves the intended resting state', () => {
  const machine = new AnimationStateMachine('billu');
  machine.setBaseState('sleepy');
  const old = machine.playSequence(['wave', 'happy']);
  const switched = machine.switchPet('billy');
  assert.equal(switched.petId, 'billy');
  assert.equal(switched.activeState, 'sleepy');
  assert.equal(switched.desiredBaseState, 'sleepy');
  assert.ok(switched.playbackId > old.playbackId);
  assert.equal(switched.activeAnimation?.spriteUrl, getAnimationDefinition('sleepy', 'billy')?.spriteUrl);
  assert.deepEqual(machine.completeActiveAnimation(old.playbackId), switched);
  const next = machine.playReaction('wave');
  assert.equal(machine.completeActiveAnimation(old.playbackId).playbackId, next.playbackId);
  assert.equal(machine.completeActiveAnimation(next.playbackId).activeState, 'sleepy');
});

test('switching cats preserves active reminders and timer celebrations with fresh playback identity', () => {
  for (const state of ['reminder', 'celebrate'] as const) {
    const machine = new AnimationStateMachine('billu');
    const original = machine.playPriorityAnimation(state);
    const switched = machine.switchPet('billy');
    assert.equal(switched.activeState, state);
    assert.ok(switched.playbackId > original.playbackId);
    assert.equal(switched.activeAnimation?.spriteUrl, getAnimationDefinition(state, 'billy')?.spriteUrl);
    assert.deepEqual(machine.completeActiveAnimation(original.playbackId), switched);
    assert.equal(machine.releasePriorityAnimation(state).activeState, 'idle');
  }
});

test('missing artwork and delayed failures stay scoped to their own cat', () => {
  const machine = new AnimationStateMachine('billu');
  machine.markAnimationMissing('wave', 'billu');
  assert.equal(machine.playReaction('wave').activeState, 'idle');
  machine.switchPet('billy');
  machine.markAnimationMissing('wave', 'billu');
  const billy = machine.playReaction('wave');
  assert.equal(billy.activeState, 'wave');
  assert.equal(machine.markAnimationMissing('wave', 'billu').playbackId, billy.playbackId);
  machine.switchPet('billu');
  assert.equal(machine.playReaction('wave').activeState, 'wave');
});

test('rapid cat switches cannot reuse a completion identity or carry a hover dance forward', () => {
  const machine = new AnimationStateMachine('billu');
  const hover = machine.playHoverDance();
  const billy = machine.switchPet('billy');
  const billu = machine.switchPet('billu');
  assert.equal(billy.activeState, 'idle');
  assert.equal(billu.activeState, 'idle');
  assert.ok(hover.playbackId < billy.playbackId && billy.playbackId < billu.playbackId);
  assert.deepEqual(machine.completeActiveAnimation(hover.playbackId), billu);
  assert.deepEqual(machine.completeActiveAnimation(billy.playbackId), billu);
  assert.deepEqual(machine.switchPet('billu'), billu);
});

test('variable GIF timing preserves each pose dwell and completes after the final dwell', () => {
  const timer = fakeClock();
  const frames: number[] = [];
  let completed = 0;
  startFrameScheduler({ frames: 3, fps: 10, frameDurationsMs: [40, 120, 80], loop: true,
    maxCycles: 2, clock: timer.clock, onFrame: (frame) => frames.push(frame), onComplete: () => completed++ });
  timer.advance(39);
  assert.deepEqual(frames, [0]);
  timer.advance(1);
  assert.deepEqual(frames, [0, 1]);
  timer.advance(120);
  assert.deepEqual(frames, [0, 1, 2]);
  timer.advance(80);
  assert.deepEqual(frames, [0, 1, 2, 0]);
  timer.advance(239);
  assert.equal(completed, 0);
  timer.advance(1);
  assert.equal(completed, 1);
  assert.equal(timer.pending(), 0);
});

test('Billy finite reactions complete in reduced motion while resting has no cosmetic wakeups', () => {
  const timer = fakeClock();
  const machine = new AnimationStateMachine('billy');
  const resting = machine.getSnapshot().activeAnimation!;
  const idle = startFrameScheduler({ ...resting, reducedMotion: true, clock: timer.clock, onFrame: () => undefined });
  assert.equal(timer.pending(), 0);
  idle.stop();
  const reaction = machine.playReaction('dance');
  const frames: number[] = [];
  startFrameScheduler({ ...reaction.activeAnimation!, maxCycles: reaction.maxCycles, reducedMotion: true,
    clock: timer.clock, onFrame: (frame) => frames.push(frame),
    onComplete: () => machine.completeActiveAnimation(reaction.playbackId) });
  timer.advance(30_000, true);
  assert.equal(machine.getSnapshot().activeState, 'idle');
  assert.deepEqual(frames, [0]);
  assert.equal(timer.pending(), 0);
});
