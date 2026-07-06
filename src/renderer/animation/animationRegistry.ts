import metadata from '../../../assets/billu_sprite_pack/metadata.json';
import { toSpriteAssetUrl } from '../../shared/spriteAssets';

export type AppAnimationState =
  | 'idle'
  | 'dance'
  | 'wave'
  | 'jump'
  | 'spin'
  | 'sleepy'
  | 'reminder'
  | 'celebrate';

export type BaseAnimationState = Extract<AppAnimationState, 'idle' | 'dance' | 'sleepy'>;
export type ClickTrickAnimationState = Extract<AppAnimationState, 'wave' | 'jump' | 'spin'>;
export type PriorityAnimationState = Extract<AppAnimationState, 'reminder' | 'celebrate'>;

export type SpriteAnimation = {
  appState: AppAnimationState;
  spriteState: string;
  spritesheet: string;
  spriteUrl: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  fps: number;
  columns: number;
  rows: number;
  loop: boolean;
  kind: 'loop' | 'oneshot';
  priority: number;
};

const spriteStateByAppState = {
  idle: 'idle',
  dance: 'dance_smooth_24fps',
  wave: 'wave',
  jump: 'jump',
  spin: 'spin',
  sleepy: 'sleepy',
  reminder: 'reminder_alert',
  celebrate: 'celebrate'
} as const satisfies Record<AppAnimationState, keyof typeof metadata.animations>;

export const animationPriority = {
  idle: 10,
  sleepy: 10,
  dance: 20,
  wave: 30,
  jump: 30,
  spin: 30,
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

export function getAnimationDefinition(appState: AppAnimationState): SpriteAnimation | undefined {
  return registry.get(appState);
}

export function getPreloadAnimations(): SpriteAnimation[] {
  return PRELOAD_ANIMATION_STATES.map((state) => registry.get(state)).filter(isSpriteAnimation);
}

export function getFallbackAnimation(): SpriteAnimation | undefined {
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
  const spriteState = spriteStateByAppState[appState];
  const source = metadata.animations[spriteState];

  if (!source || (source.kind !== 'loop' && source.kind !== 'oneshot')) {
    return undefined;
  }

  try {
    return {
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
