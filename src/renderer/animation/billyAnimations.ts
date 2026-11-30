import metadata from '../../../assets/billy_sprite_pack/metadata.json';
import { toSpriteAssetUrl } from '../../shared/spriteAssets';
import { animationPriority, type AppAnimationState, type SpriteAnimation } from './animationRegistry';
import { getBillyCustomAnimation } from './billyCustomAnimations';
import { createSpriteMotion, finish, isInteractionAnimationState, settled, type Motion } from './derivedAnimations';

// Existing dance and resting moves keep the supplied GIF and their original timing.
const motions: Partial<Record<AppAnimationState, Motion>> = {
  idle: { durationMs: 6400, poses: [settled, [0.5, 0, -1, 0.5], finish] },
  sleepy: { durationMs: 8000, poses: [settled, [0.5, 1, 3, 3], finish] },
  wave: { durationMs: 1600, poses: [settled, [0.22, -10, -3, -7], [0.48, 0, 0, 0], [0.73, 10, -3, 7], finish] },
  jump: { durationMs: 1500, poses: [settled, [0.24, -5, -20, -4], [0.48, 0, 0, 0], [0.7, 5, -12, 4], finish] },
  spin: { durationMs: 1800, poses: [settled, [0.2, -7, -2, -12], [0.48, 7, -7, 14], [0.73, -3, -2, -6], finish] },
  happy: { durationMs: 1400, poses: [settled, [0.25, 0, -5, -4], [0.5, 0, 0, 0], [0.75, 0, -5, 4], finish] },
  reminder: { durationMs: 2600, poses: [settled, [0.18, 0, -6, -4], [0.38, 0, 0, 0], [0.58, 0, -4, 4], [0.78, 0, 0, 0], finish] },
  celebrate: { durationMs: 2700, poses: [settled, [0.2, -8, -12, -9], [0.4, 0, 0, 0], [0.62, 8, -16, 9], [0.82, 0, -3, -3], finish] }
};

const registry = new Map<AppAnimationState, SpriteAnimation>();

export function getBillyAnimation(appState: AppAnimationState): SpriteAnimation {
  const cached = registry.get(appState);
  if (cached) return cached;
  if (isInteractionAnimationState(appState)) {
    const animation = getBillyCustomAnimation(appState, animationPriority[appState]);
    registry.set(appState, animation);
    return animation;
  }
  const source = metadata.animations.dance;
  const motion = motions[appState];
  const animatedPose = appState === 'dance' || appState === 'wave' || appState === 'happy' || appState === 'celebrate';
  const sourceDuration = source.frameDurationsMs.reduce((sum, duration) => sum + duration, 0);
  const loop = appState === 'idle' || appState === 'sleepy' || appState === 'dance' || appState === 'reminder';
  const animation: SpriteAnimation = {
    petId: 'billy', appState, spriteState: appState === 'dance' ? 'dance' : `billy_${appState}`,
    spritesheet: source.spritesheet,
    spriteUrl: toSpriteAssetUrl(source.spritesheet, 'billy'),
    frameWidth: source.frameWidth, frameHeight: source.frameHeight,
    pixelRatio: 'pixelRatio' in source ? Number(source.pixelRatio) : 1,
    columns: source.columns, rows: source.rows,
    frames: animatedPose ? source.frames : 1,
    fps: motion ? (animatedPose ? source.frames : 1) * 1000 / motion.durationMs : source.fps,
    frameDurationsMs: animatedPose ? source.frameDurationsMs.map((duration) => duration * (motion ? motion.durationMs / sourceDuration : 1)) : undefined,
    sourceFrame: animatedPose ? undefined : metadata.preparation.neutralFrameIndex,
    loop, kind: loop ? 'loop' : 'oneshot', priority: animationPriority[appState],
    motion: motion ? createSpriteMotion(motion) : undefined
  };
  registry.set(appState, animation);
  return animation;
}
