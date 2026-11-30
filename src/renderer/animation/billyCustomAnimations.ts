import metadata from '../../../assets/billy_sprite_pack/custom/metadata.json';
import type { InteractionCommand } from '../../shared/companionTypes';
import { toSpriteAssetUrl } from '../../shared/spriteAssets';
import type { SpriteAnimation } from './animationRegistry';

// Each clip plays actual drawn poses; no mesh deformation or pose interpolation runs here.
// The shared scheduler owns completion, pause/resume, and reduced-motion timing.
export function getBillyCustomAnimation(appState: InteractionCommand, priority: number): SpriteAnimation {
  const source = metadata.animations[appState];
  // Hash the prepared PNG so both artwork and registration corrections invalidate the cache.
  const revision = source.preparedSha256.slice(0, 12);
  return {
    petId: 'billy',
    appState,
    spriteState: `billy_${appState}`,
    spritesheet: source.spritesheet,
    spriteUrl: `${toSpriteAssetUrl(source.spritesheet, 'billy')}?v=${revision}`,
    frameWidth: source.frameWidth,
    frameHeight: source.frameHeight,
    pixelRatio: source.pixelRatio,
    columns: source.columns,
    rows: source.rows,
    frames: source.frames,
    fps: source.fps,
    frameDurationsMs: source.frameDurationsMs,
    loop: false,
    kind: 'oneshot',
    priority
  };
}
