import assert from 'node:assert/strict';
import test from 'node:test';
import { AnimationStateMachine } from '../src/renderer/animation/animationStateMachine';
import { getAnimationDefinition, getPreloadAnimations } from '../src/renderer/animation/animationRegistry';

test('happy uses and preloads the unmodified supplied loop, but reactions are bounded', () => {
  assert.equal(getAnimationDefinition('happy')?.spriteState, 'happy');
  assert.equal(getAnimationDefinition('happy')?.loop, true);
  assert.equal(getAnimationDefinition('happy')?.frames, 24);
  assert.ok(getPreloadAnimations().some((animation) => animation.appState === 'happy'));
  const machine = new AnimationStateMachine();
  const happy = machine.playReaction('happy');
  assert.equal(happy.maxCycles, 1);
  assert.equal(machine.completeActiveAnimation(happy.playbackId).activeState, 'idle');
});

test('hover dances twice and settles, while repeated hover does not restart it', () => {
  const machine = new AnimationStateMachine();
  machine.setBaseState('sleepy');
  const dancing = machine.playHoverDance();
  assert.equal(dancing.maxCycles, 2);
  assert.equal(machine.playHoverDance().playbackId, dancing.playbackId);
  assert.equal(machine.completeActiveAnimation(dancing.playbackId).activeState, 'sleepy');
});

test('ordinary reactions finish without interruption or a backlog', () => {
  const machine = new AnimationStateMachine();
  const reaction = machine.playReaction('wave');
  assert.equal(machine.playReaction('spin').playbackId, reaction.playbackId);
  machine.setBaseState('sleepy');
  machine.cancelHoverDance();
  assert.equal(machine.getSnapshot().activeState, 'wave');
  assert.equal(machine.completeActiveAnimation(reaction.playbackId).activeState, 'sleepy');
});

test('reminder > celebration > explicit dance > hover > resting', () => {
  const machine = new AnimationStateMachine();
  machine.playHoverDance();
  const reaction = machine.playReaction('dance');
  assert.equal(reaction.maxCycles, 1);
  const celebration = machine.playPriorityAnimation('celebrate');
  assert.equal(celebration.activeState, 'celebrate');
  assert.equal(machine.playReaction('happy').playbackId, celebration.playbackId);
  const reminder = machine.playPriorityAnimation('reminder');
  assert.equal(machine.playPriorityAnimation('celebrate').playbackId, reminder.playbackId);
  assert.equal(machine.cancelReactions().activeState, 'reminder');
  assert.equal(machine.completeActiveAnimation(reminder.playbackId).activeState, 'reminder');
  assert.equal(machine.releasePriorityAnimation('reminder').activeState, 'idle');
});

test('obsolete completions cannot finish a newer instance of the same state', () => {
  const machine = new AnimationStateMachine();
  const first = machine.playSequence(['wave', 'wave', 'happy']);
  const second = machine.completeActiveAnimation(first.playbackId);
  assert.equal(second.activeState, 'wave');
  assert.notEqual(first.playbackId, second.playbackId);
  assert.equal(machine.completeActiveAnimation(first.playbackId).playbackId, second.playbackId);
  const happy = machine.completeActiveAnimation(second.playbackId);
  assert.equal(happy.activeState, 'happy');
  assert.equal(happy.maxCycles, 1);
  assert.equal(machine.completeActiveAnimation(happy.playbackId).activeState, 'idle');
});

test('interruption cancels a routine, and stale release/completion cannot release the alert', () => {
  const machine = new AnimationStateMachine();
  const wave = machine.playSequence(['wave', 'happy']);
  machine.playPriorityAnimation('reminder');
  assert.equal(machine.completeActiveAnimation(wave.playbackId).activeState, 'reminder');
  assert.equal(machine.releasePriorityAnimation('celebrate').activeState, 'reminder');
  assert.equal(machine.releasePriorityAnimation('reminder').activeState, 'idle');
});

test('missing artwork safely resolves to an available base without replaying a routine', () => {
  const machine = new AnimationStateMachine();
  machine.setBaseState('sleepy');
  machine.playSequence(['wave', 'happy']);
  assert.equal(machine.markAnimationMissing('wave').activeState, 'sleepy');
  assert.equal(machine.markAnimationMissing('sleepy').activeState, 'idle');
  const idleFailure = new AnimationStateMachine();
  assert.equal(idleFailure.markAnimationMissing('idle').activeState, 'sleepy', 'Another resting sheet keeps the companion visible');
  assert.equal(idleFailure.markAnimationAvailable('idle').activeState, 'idle');
});

test('recovered sheets restore the desired resting state and re-enable reactions without stale-cat writes', () => {
  for (const petId of ['billu', 'billy'] as const) {
    const machine = new AnimationStateMachine(petId);
    machine.setBaseState('sleepy');
    machine.markAnimationMissing('sleepy');
    assert.equal(machine.getSnapshot().activeState, 'idle');
    machine.markAnimationAvailable('sleepy', petId === 'billu' ? 'billy' : 'billu');
    assert.equal(machine.getSnapshot().activeState, 'idle');
    assert.equal(machine.markAnimationAvailable('sleepy', petId).activeState, 'sleepy');
    const restored = machine.getSnapshot();
    assert.equal(machine.markAnimationAvailable('sleepy', petId).playbackId, restored.playbackId);
    machine.markAnimationMissing('wave');
    assert.equal(machine.playReaction('wave').activeState, 'sleepy');
    machine.markAnimationAvailable('wave');
    assert.equal(machine.playReaction('wave').activeState, 'wave');
    machine.playPriorityAnimation('reminder');
    machine.markAnimationMissing('idle');
    assert.equal(machine.markAnimationAvailable('idle').activeState, 'reminder');
  }
});

test('continuous hover resumes after explicit play and stops when the pointer leaves during that reaction', () => {
  for (const petId of ['billu', 'billy'] as const) {
    const machine = new AnimationStateMachine(petId);
    machine.setBaseState('dance');
    const first = machine.playReaction('boop');
    assert.equal(machine.completeActiveAnimation(first.playbackId).activeState, 'dance');
    const second = machine.playReaction('peek');
    machine.setBaseState('idle');
    assert.equal(machine.getSnapshot().activeState, 'peek');
    assert.equal(machine.completeActiveAnimation(second.playbackId).activeState, 'idle');
  }
});

test('missing reminder artwork never releases its priority, including before claim and after recovery', () => {
  for (const petId of ['billu', 'billy'] as const) for (const failedBeforeClaim of [false, true]) {
    const machine = new AnimationStateMachine(petId);
    machine.setBaseState('sleepy');
    if (failedBeforeClaim) machine.markAnimationMissing('reminder');
    machine.playPriorityAnimation('reminder');
    const missing = machine.markAnimationMissing('reminder');
    assert.equal(missing.activeState, 'reminder');
    assert.equal(missing.activeAnimation?.appState, 'sleepy', 'An available resting sheet remains visible');
    assert.equal(machine.playReaction('wave').activeState, 'reminder');
    assert.equal(machine.playPriorityAnimation('celebrate').activeState, 'reminder');
    assert.equal(machine.completeActiveAnimation(missing.playbackId).activeState, 'reminder');
    const recovered = machine.markAnimationAvailable('reminder');
    assert.equal(recovered.activeState, 'reminder');
    assert.equal(recovered.activeAnimation?.appState, 'reminder');
    assert.equal(machine.releasePriorityAnimation('reminder').activeState, 'sleepy');
  }
});
