import metadata from '../../../assets/billu_sprite_pack/metadata.json';
import { toSpriteAssetUrl } from '../../shared/spriteAssets';
import type { PetId } from '../../shared/petTypes';
import type { InteractionCommand } from '../../shared/companionTypes';
import { getBillyAnimation } from './billyAnimations';
import { deriveInteractionAnimation, isInteractionAnimationState } from './derivedAnimations';

export type AppAnimationState =
  | InteractionCommand
  | 'idle'
  | 'dance'
  | 'wave'
  | 'jump'
  | 'spin'
  | 'happy'
  | 'sleepy'
  | 'reminder'
  | 'celebrate';

export type BaseAnimationState = Extract<AppAnimationState, 'idle' | 'dance' | 'sleepy'>;
export type ClickTrickAnimationState = Extract<AppAnimationState, 'wave' | 'jump' | 'spin'>;
export type ReactionAnimationState = Extract<AppAnimationState, InteractionCommand | 'wave' | 'jump' | 'spin' | 'happy' | 'dance'>;
export type PriorityAnimationState = Extract<AppAnimationState, 'reminder' | 'celebrate'>;

export type SpriteAnimation = {
  petId: PetId;
  appState: AppAnimationState;
  spriteState: string;
  spritesheet: string;
  spriteUrl: string;
  frameWidth: number;
  frameHeight: number;
  pixelRatio?: number;
  frames: number;
  fps: number;
  columns: number;
  rows: number;
  loop: boolean;
  kind: 'loop' | 'oneshot';
  priority: number;
  frameDurationsMs?: readonly number[];
  sourceFrame?: number;
  motion?: { keyframes: Keyframe[]; durationMs: number };
};

const spriteStateByAppState = {
  idle: 'idle',
  dance: 'dance_smooth_24fps',
  wave: 'wave',
  jump: 'jump',
  spin: 'spin',
  happy: 'happy',
  sleepy: 'sleepy',
  reminder: 'reminder_alert',
  celebrate: 'celebrate'
} as const satisfies Record<Exclude<AppAnimationState, InteractionCommand>, keyof typeof metadata.animations>;

export const animationPriority = {
  idle: 10,
  sleepy: 10,
  dance: 20,
  wave: 30,
  jump: 30,
  spin: 30,
  happy: 30,
  nuzzle: 30,
  peek: 30,
  scoot: 30,
  boop: 30,
  celebrate: 40,
  reminder: 50
} as const satisfies Record<AppAnimationState, number>;

export const CLICK_TRICK_STATES: ClickTrickAnimationState[] = ['wave', 'jump', 'spin'];
export const PRELOAD_ANIMATION_STATES: AppAnimationState[] = [
  'idle',
  'dance',
  'wave',
  'jump',
  'spin',
  'happy',
  'nuzzle',
  'peek',
  'scoot',
  'boop',
  'sleepy',
  'reminder',
  'celebrate'
];

const registry = new Map<AppAnimationState, SpriteAnimation>();

for (const appState of PRELOAD_ANIMATION_STATES) {
  const animation = normalizeAnimation(appState);

  if (animation) {
    registry.set(appState, animation);
  }
}

export function getAnimationDefinition(appState: AppAnimationState, petId: PetId = 'billu'): SpriteAnimation | undefined {
  return petId === 'billy' ? getBillyAnimation(appState) : registry.get(appState);
}

export function getPreloadAnimations(petId: PetId = 'billu'): SpriteAnimation[] {
  return PRELOAD_ANIMATION_STATES.map((state) => getAnimationDefinition(state, petId)).filter(isSpriteAnimation);
}

export function getFallbackAnimation(petId: PetId = 'billu'): SpriteAnimation | undefined {
  if (petId === 'billy') return getBillyAnimation('idle');
  return registry.get('idle') ?? registry.values().next().value;
}

export function isBaseAnimationState(appState: AppAnimationState): appState is BaseAnimationState {
  return appState === 'idle' || appState === 'dance' || appState === 'sleepy';
}

export function isClickTrickAnimationState(appState: AppAnimationState): appState is ClickTrickAnimationState {
  return appState === 'wave' || appState === 'jump' || appState === 'spin';
}

export function isOneShotAnimation(animation: SpriteAnimation): boolean {
  return animation.kind === 'oneshot' || !animation.loop;
}

function normalizeAnimation(appState: AppAnimationState): SpriteAnimation | undefined {
  if (isInteractionAnimationState(appState)) {
    const idle = normalizeAnimation('idle');
    return idle ? deriveInteractionAnimation(idle, appState, animationPriority[appState]) : undefined;
  }
  const spriteState = spriteStateByAppState[appState];
  const source = metadata.animations[spriteState];

  if (!source || (source.kind !== 'loop' && source.kind !== 'oneshot')) {
    return undefined;
  }

  try {
    return {
      petId: 'billu',
      appState,
      spriteState,
      spritesheet: source.spritesheet,
      spriteUrl: toSpriteAssetUrl(source.spritesheet),
      frameWidth: source.frameWidth,
      frameHeight: source.frameHeight,
      frames: source.frames,
      fps: source.fps,
      columns: source.columns,
      rows: source.rows,
      loop: source.loop,
      kind: source.kind,
      priority: animationPriority[appState]
    };
  } catch {
    return undefined;
  }
}

function isSpriteAnimation(animation: SpriteAnimation | undefined): animation is SpriteAnimation {
  return Boolean(animation);
}
