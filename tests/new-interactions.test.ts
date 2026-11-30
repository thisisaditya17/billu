import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import customMetadata from '../assets/billy_sprite_pack/custom/metadata.json';
import originalMetadata from '../assets/billy_sprite_pack/metadata.json';
import type { CustomAnimationInput } from '../scripts/billy-custom-normalize';
import { AnimationStateMachine } from '../src/renderer/animation/animationStateMachine';
import { getAnimationDefinition, getPreloadAnimations } from '../src/renderer/animation/animationRegistry';
import { startFrameScheduler } from '../src/renderer/animation/frameScheduler';
import { createFrameTimeline } from '../src/renderer/animation/frameTimeline';
import { getSpriteFramePosition, getSpriteLayout } from '../src/renderer/animation/spriteLayout';
import { choosePlayReaction } from '../src/renderer/pet/behaviorPolicy';
import { PETS } from '../src/shared/petTypes';
import { fakeClock } from './animationClock';

const interactions = ['nuzzle', 'peek', 'scoot', 'boop'] as const;

test('both cats expose and preload finite interactions using their own animation packs', () => {
  const billySheets = new Set<string>();
  for (const petId of ['billu', 'billy'] as const) {
    const advertised = PETS[petId].interactions.map(({ command }) => command);
    assert.deepEqual([...advertised].sort(), [...interactions].sort());
    const preloaded = getPreloadAnimations(petId);
    for (const state of interactions) {
      const definition = getAnimationDefinition(state, petId)!;
      assert.ok(preloaded.includes(definition));
      assert.equal(definition.loop, false);
      assert.equal(definition.kind, 'oneshot');
      if (petId === 'billy') {
        billySheets.add(definition.spriteUrl);
        assert.equal(definition.spritesheet, `custom/spritesheets/${state}_grid.png`);
        assert.ok(definition.frames >= 12, 'Billy reactions play a sequence of individually drawn source frames');
        assert.equal(definition.frames, customMetadata.sources[state].sourceFrameIndices.length);
        assert.equal(definition.sourceFrame, undefined, 'Custom reactions play every pose');
        assert.equal(definition.motion, undefined, 'Drawn poses play directly from their prepared atlas');
      } else {
        assert.equal(definition.spriteUrl, getAnimationDefinition('idle', 'billu')!.spriteUrl);
        assert.ok(definition.motion && definition.motion.durationMs > 0);
        const keyframes = definition.motion.keyframes;
        assert.equal(keyframes[0].transform, keyframes.at(-1)?.transform, 'Each reaction settles at its starting pose');
        for (const keyframe of keyframes) {
          assert.doesNotMatch(String(keyframe.transform), /scale[XY]\(|skew|matrix|perspective/i,
            'Derived Billu motion must preserve proportions');
        }
      }
    }
  }
  assert.equal(billySheets.size, interactions.length, 'Each Billy interaction uses its own atlas');
});

test('Billy interactions use separate generated sequences with traceable source frames', () => {
  const sourceGif = readFileSync(new URL('../assets/billy_sprite_pack/source.gif', import.meta.url));
  const originalHash = createHash('sha256').update(sourceGif).digest('hex');
  assert.equal(originalHash, originalMetadata.source.sha256, 'The original GIF remains unchanged');
  assert.deepEqual(customMetadata.preparation.operations, ['grid crop', 'translation', 'uniform sequence scaling'],
    'Preparing generated frames must not introduce warping, deformation, or synthetic in-betweens');
  const atlasHashes = new Set<string>();
  const sourceHashes = new Set<string>();
  const authored = JSON.parse(readFileSync(new URL('../assets/billy_sprite_pack/custom/import-config.json', import.meta.url), 'utf8')) as {
    animations: Record<(typeof interactions)[number], CustomAnimationInput>;
  };
  for (const state of interactions) {
    const source = customMetadata.sources[state];
    const animation = customMetadata.animations[state];
    const input = authored.animations[state];
    const sourceFile = new URL(`../assets/billy_sprite_pack/${source.fileName}`, import.meta.url);
    assert.equal(createHash('sha256').update(readFileSync(sourceFile)).digest('hex'), source.sha256);
    assert.notEqual(source.sha256, originalHash, `${state} uses a generated sequence rather than deforming the original GIF`);
    assert.equal(source.fileName, `custom/source/${state}.png`);
    sourceHashes.add(source.sha256);
    const atlasFile = new URL(`../assets/billy_sprite_pack/${animation.spritesheet}`, import.meta.url);
    const atlasHash = createHash('sha256').update(readFileSync(atlasFile)).digest('hex');
    assert.equal(animation.preparedSha256, atlasHash, 'Prepared atlas contents own cache invalidation');
    assert.ok(getAnimationDefinition(state, 'billy')!.spriteUrl.endsWith(`?v=${atlasHash.slice(0, 12)}`));
    atlasHashes.add(atlasHash);
    assert.equal(animation.frameHashes.length, animation.frames);
    assert.ok(new Set(animation.frameHashes).size >= Math.max(12, animation.frames - 2), `${state} contains distinct drawn pixel poses`);
    assert.ok(animation.frames >= 12);
    assert.equal(animation.columns, 4);
    assert.equal(animation.rows, Math.ceil(animation.frames / animation.columns));
    const capacity = input.columns * input.rows;
    const sourceIndices = input.indices ?? Array.from({ length: capacity }, (_, index) => index);
    assert.equal(sourceIndices.length, animation.frames);
    assert.equal(new Set(sourceIndices).size, animation.frames, 'Each selected source drawing is used once');
    assert.ok(sourceIndices.every((index) => Number.isInteger(index) && index >= 0 && index < capacity));
    assert.deepEqual(source.sourceFrameIndices, sourceIndices, 'Selected source drawings follow the authored sequence');
    assert.deepEqual(animation.sourceFrameIndices, sourceIndices, 'Prepared frames correspond to the source drawings');
    assert.equal(source.sourceRects.length, animation.frames);
    assert.equal(new Set(source.sourceRects.map((rect) => JSON.stringify(rect))).size, animation.frames);
    if (input.cells) {
      assert.deepEqual(source.sourceRects, sourceIndices.map((index) => input.cells![index]),
        'Every output crop uses the authored source cell for its frame index');
    }
    assert.ok(source.sourceRects.every((rect) => rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0 &&
      rect.x + rect.width <= source.width && rect.y + rect.height <= source.height));
    assert.ok(Number.isFinite(source.scale) && source.scale > 0, 'One uniform scale applies to the complete sequence');
    assert.equal(animation.frameDurationsMs.length, animation.frames);
    assert.ok(animation.frameDurationsMs.every((duration) => Number.isFinite(duration) && duration >= 20 && duration <= 2000));
    const duration = animation.frameDurationsMs.reduce((sum, frame) => sum + frame, 0);
    assert.equal(duration, animation.durationMs);
    assert.ok(duration > 0 && duration <= 5000, `${state} remains a short finite reaction`);
    assert.equal(animation.frameWidth, 512);
    assert.equal(animation.frameHeight, 512);
    assert.equal(animation.pixelRatio, 2);
  }
  assert.equal(atlasHashes.size, interactions.length, 'Each interaction has a distinct drawn sequence');
  assert.equal(sourceHashes.size, interactions.length, 'Each interaction has its own generated source PNG');
  for (const { command, label } of PETS.billy.interactions) {
    assert.equal(label, customMetadata.animations[command].label, 'Menu names describe the prepared interaction');
  }
  assert.equal(PETS.billy.thumbnailPath, 'billy_thumbnail.png', 'The original cat remains the picker identity');
});

test('each new interaction completes once and returns to the latest resting state', () => {
  for (const petId of ['billu', 'billy'] as const) {
    for (const state of interactions) {
      const timer = fakeClock();
      const machine = new AnimationStateMachine(petId);
      const reaction = machine.playReaction(state);
      const animation = reaction.activeAnimation!;
      assert.equal(reaction.activeState, state);
      assert.equal(reaction.maxCycles, 1);
      machine.setBaseState('sleepy');
      const duration = createFrameTimeline(animation.frames, animation.fps, animation.frameDurationsMs).cycleDuration;
      let completions = 0;
      startFrameScheduler({ ...animation, maxCycles: reaction.maxCycles, clock: timer.clock,
        onFrame: () => undefined, onComplete: () => { completions++; machine.completeActiveAnimation(reaction.playbackId); } });
      timer.advance(Math.floor(duration) - 1);
      assert.equal(machine.getSnapshot().activeState, state, `${petId} ${state} retains its last dwell`);
      timer.advance(2);
      assert.equal(machine.getSnapshot().activeState, 'sleepy');
      assert.equal(completions, 1);
      assert.equal(timer.pending(), 0);
      timer.advance(30_000);
      assert.equal(completions, 1);
    }
  }
});

test('new reactions cannot queue over an existing reaction or interrupt priority alerts', () => {
  for (const petId of ['billu', 'billy'] as const) {
    for (const state of interactions) {
      const machine = new AnimationStateMachine(petId);
      const reaction = machine.playReaction(state);
      assert.equal(machine.playReaction('wave').playbackId, reaction.playbackId);
      const celebration = machine.playPriorityAnimation('celebrate');
      assert.equal(machine.playReaction(state).playbackId, celebration.playbackId);
      const reminder = machine.playPriorityAnimation('reminder');
      assert.equal(machine.playReaction(state).playbackId, reminder.playbackId);
      assert.equal(machine.completeActiveAnimation(reaction.playbackId).activeState, 'reminder');
      assert.equal(machine.releasePriorityAnimation('reminder').activeState, 'idle');
      assert.equal(machine.completeActiveAnimation(reaction.playbackId).activeState, 'idle');
    }
  }
});

test('new interactions remain finite in reduced motion without extra frame wakeups', () => {
  for (const petId of ['billu', 'billy'] as const) {
    for (const state of interactions) {
      const timer = fakeClock();
      const machine = new AnimationStateMachine(petId);
      const reaction = machine.playReaction(state);
      const frames: number[] = [];
      startFrameScheduler({ ...reaction.activeAnimation!, maxCycles: reaction.maxCycles, reducedMotion: true,
        clock: timer.clock, onFrame: (frame) => frames.push(frame),
        onComplete: () => machine.completeActiveAnimation(reaction.playbackId) });
      assert.equal(timer.pending(), 1);
      timer.advance(30_000, true);
      assert.deepEqual(frames, [0]);
      assert.equal(machine.getSnapshot().activeState, 'idle');
      assert.equal(timer.calls(), 1);
      assert.equal(timer.pending(), 0);
    }
  }
});

test('pausing a new interaction freezes its deadline and resumes only the remaining duration', () => {
  for (const petId of ['billu', 'billy'] as const) {
    const timer = fakeClock();
    const machine = new AnimationStateMachine(petId);
    const reaction = machine.playReaction('peek');
    const animation = reaction.activeAnimation!;
    const duration = createFrameTimeline(animation.frames, animation.fps, animation.frameDurationsMs).cycleDuration;
    const options = { ...animation, maxCycles: reaction.maxCycles, clock: timer.clock,
      onFrame: () => undefined, onComplete: () => machine.completeActiveAnimation(reaction.playbackId) };
    const playback = startFrameScheduler(options);
    timer.advance(Math.floor(duration / 2));
    playback.stop();
    const progress = playback.getProgress();
    timer.advance(60_000);
    assert.equal(playback.getProgress(), progress);
    assert.equal(timer.pending(), 0);
    assert.equal(machine.getSnapshot().activeState, 'peek');
    startFrameScheduler({ ...options, initialProgress: progress });
    timer.advance(Math.ceil(duration / 2) - 1);
    assert.equal(machine.getSnapshot().activeState, 'peek');
    timer.advance(2);
    assert.equal(machine.getSnapshot().activeState, 'idle');
    assert.equal(timer.pending(), 0);
  }
});

test('surprise can reach every new interaction and excludes the previous choice', () => {
  const available = ['wave', 'jump', 'spin', ...interactions] as const;
  for (const previous of available) {
    const observed = new Set<string>();
    for (let index = 0; index <= 100; index++) {
      const next = choosePlayReaction(previous, 'jump', available, () => index / 100);
      assert.notEqual(next, previous);
      assert.ok(available.includes(next));
      observed.add(next);
    }
    assert.deepEqual([...observed].sort(), available.filter((state) => state !== previous).sort());
  }
  assert.equal(choosePlayReaction('boop', 'boop', ['boop'], () => 1), 'boop');
});

test('higher density Billy textures preserve logical size, grid offsets, and neutral poses', () => {
  const dance = getAnimationDefinition('dance', 'billy')!;
  assert.ok(dance.pixelRatio && dance.pixelRatio >= 2);
  assert.equal(dance.frameWidth, 256 * dance.pixelRatio);
  assert.equal(dance.frameHeight, 256 * dance.pixelRatio);
  assert.deepEqual(getSpriteLayout(dance), { frameWidth: 256, frameHeight: 256, backgroundWidth: 1536, backgroundHeight: 1280 });
  assert.deepEqual(getSpriteFramePosition(dance, 0), { x: 0, y: 0 });
  assert.deepEqual(getSpriteFramePosition(dance, 5), { x: 1280, y: 0 });
  assert.deepEqual(getSpriteFramePosition(dance, 6), { x: 0, y: 256 });
  assert.deepEqual(getSpriteFramePosition(dance, 29), { x: 1280, y: 1024 });
  for (const definition of getPreloadAnimations('billy')) {
    const layout = getSpriteLayout(definition);
    assert.equal(layout.frameWidth, 256);
    assert.equal(layout.frameHeight, 256);
    for (let frame = 0; frame < definition.frames; frame++) {
      const position = getSpriteFramePosition(definition, frame);
      assert.ok(position.x >= 0 && position.x <= layout.backgroundWidth - layout.frameWidth);
      assert.ok(position.y >= 0 && position.y <= layout.backgroundHeight - layout.frameHeight);
      if (definition.sourceFrame !== undefined) {
        assert.equal(definition.spriteUrl, dance.spriteUrl, 'Quiet poses retain the supplied GIF artwork');
        assert.equal(definition.sourceFrame, originalMetadata.preparation.neutralFrameIndex);
        assert.deepEqual(position, getSpriteFramePosition(dance, originalMetadata.preparation.neutralFrameIndex));
      }
    }
  }
  for (const state of interactions) {
    const custom = getAnimationDefinition(state, 'billy')!;
    assert.deepEqual(getSpriteLayout(custom), {
      frameWidth: 256, frameHeight: 256,
      backgroundWidth: custom.columns * 256, backgroundHeight: custom.rows * 256
    });
    const last = custom.frames - 1;
    assert.deepEqual(getSpriteFramePosition(custom, last), {
      x: (last % custom.columns) * 256, y: Math.floor(last / custom.columns) * 256
    });
  }
  const original = getAnimationDefinition('idle', 'billu')!;
  assert.equal(getSpriteLayout(original).frameWidth, original.frameWidth);
  assert.deepEqual(getSpriteFramePosition(original, original.columns), { x: 0, y: original.frameHeight });
});
