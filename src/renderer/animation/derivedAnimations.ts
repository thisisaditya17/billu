import type { InteractionCommand } from '../../shared/companionTypes';
import type { PetId } from '../../shared/petTypes';
import type { AppAnimationState, SpriteAnimation } from './animationRegistry';

export type Pose = readonly [offset: number, x: number, y: number, angle: number];
export type Motion = { durationMs: number; poses: readonly Pose[] };

export const settled: Pose = [0, 0, 0, 0];
export const finish: Pose = [1, 0, 0, 0];

// These derived reactions move supplied artwork as a rigid shape. Both ends settle
// at the original pose so interrupting or finishing a reaction cannot leave drift.
const interactionMotions: Record<PetId, Record<InteractionCommand, Motion>> = {
  billu: {
    nuzzle: { durationMs: 1900, poses: [settled, [0.28, 6, 1, 5], [0.48, 9, 0, 7], [0.68, 7, 1, 5], finish] },
    peek: { durationMs: 1650, poses: [settled, [0.28, -9, -2, -5], [0.46, -9, -2, -5], [0.72, 5, -1, 3], finish] },
    scoot: { durationMs: 1750, poses: [settled, [0.19, -7, -3, -3], [0.37, -13, 0, 0], [0.56, -5, -3, 3], [0.77, 5, 0, 0], finish] },
    boop: { durationMs: 1050, poses: [settled, [0.2, 0, 3, 3], [0.44, 0, -6, -4], [0.7, 0, 1, 1], finish] }
  },
  billy: {
    nuzzle: { durationMs: 1800, poses: [settled, [0.25, 10, -2, 8], [0.45, 13, 0, 10], [0.64, 10, -2, 7], finish] },
    peek: { durationMs: 1550, poses: [settled, [0.23, -16, -3, -8], [0.4, -16, -3, -8], [0.68, 10, -2, 6], finish] },
    scoot: { durationMs: 1650, poses: [settled, [0.18, -9, -5, -5], [0.35, -18, 0, -1], [0.55, 0, -6, 5], [0.75, 15, 0, 1], finish] },
    boop: { durationMs: 1100, poses: [settled, [0.18, 0, 4, 5], [0.4, -3, -10, -7], [0.64, 1, 1, 3], [0.82, 0, -2, -1], finish] }
  }
};

export function isInteractionAnimationState(state: AppAnimationState): state is InteractionCommand {
  return Object.hasOwn(interactionMotions.billu, state);
}

export function getInteractionMotion(petId: PetId, state: InteractionCommand): Motion {
  return interactionMotions[petId][state];
}

export function createSpriteMotion(motion: Motion): NonNullable<SpriteAnimation['motion']> {
  return {
    durationMs: motion.durationMs,
    keyframes: motion.poses.map(([offset, x, y, angle]) => ({
      offset,
      easing: 'ease-in-out',
      // The pivot is in logical sprite pixels; high-density sheets keep the same geometry.
      transform: `scale(var(--pet-scale, 1)) translate(${x}px, ${y}px) translate(128px, 190px) rotate(${angle}deg) translate(-128px, -190px)`
    }))
  };
}

export function deriveInteractionAnimation(
  base: SpriteAnimation, appState: InteractionCommand, priority: number
): SpriteAnimation {
  const motion = getInteractionMotion(base.petId, appState);
  return {
    ...base, appState, spriteState: `${base.petId}_${appState}`,
    frames: 1, sourceFrame: base.sourceFrame ?? 0, fps: 1000 / motion.durationMs,
    frameDurationsMs: undefined, loop: false, kind: 'oneshot', priority,
    motion: createSpriteMotion(motion)
  };
}
