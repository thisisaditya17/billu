import { APP_SETTINGS_LIMITS } from './settingsTypes.js';

export const SOURCE_SPRITE_SIZE = 256;
const MIN_OVERLAY_STAGE_PADDING_Y = 190;
const MIN_OVERLAY_STAGE_WIDTH = 288;

export type PetStageMetrics = {
  spriteSize: number;
  spriteScale: number;
  paddingTop: number;
  paddingBottom: number;
  paddingX: number;
  windowWidth: number;
  windowHeight: number;
};

export function getPetStageMetrics(petSize: number): PetStageMetrics {
  const spriteSize = clampInteger(petSize, APP_SETTINGS_LIMITS.petSize.min, APP_SETTINGS_LIMITS.petSize.max);
  const paddingTop = Math.max(MIN_OVERLAY_STAGE_PADDING_Y, Math.round(spriteSize * 0.35));
  const paddingBottom = Math.max(MIN_OVERLAY_STAGE_PADDING_Y, Math.round(spriteSize * 0.15));
  const paddingX = Math.max(
    Math.round(spriteSize * 0.15),
    Math.ceil(Math.max(0, MIN_OVERLAY_STAGE_WIDTH - spriteSize) / 2)
  );

  return {
    spriteSize,
    spriteScale: spriteSize / SOURCE_SPRITE_SIZE,
    paddingTop,
    paddingBottom,
    paddingX,
    windowWidth: spriteSize + paddingX * 2,
    windowHeight: spriteSize + paddingTop + paddingBottom
  };
}

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, Math.round(value)));
}
