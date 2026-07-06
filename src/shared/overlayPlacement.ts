import type { PetStageMetrics } from './petStage.js';

export type OverlayRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type OverlaySize = {
  width: number;
  height: number;
};

export type OverlayPlacement = 'above' | 'below' | 'left' | 'right';

export type PetWindowLayoutContext = {
  petWindowBounds: OverlayRect;
  screenWorkArea: OverlayRect;
};

export type OverlayPlacementInput = {
  petWindowBounds: OverlayRect;
  petStageMetrics: PetStageMetrics;
  screenWorkArea: OverlayRect;
  overlaySize: OverlaySize;
  preferredPlacement?: OverlayPlacement;
  gap?: number;
  screenMargin?: number;
};

export type OverlayPlacementResult = {
  placement: OverlayPlacement;
  x: number;
  y: number;
};

const DEFAULT_GAP = 10;
const DEFAULT_SCREEN_MARGIN = 8;

export function computeOverlayPlacement(input: OverlayPlacementInput): OverlayPlacementResult {
  const gap = input.gap ?? DEFAULT_GAP;
  const screenMargin = input.screenMargin ?? DEFAULT_SCREEN_MARGIN;
  const catBounds = getCatScreenBounds(input.petWindowBounds, input.petStageMetrics);
  const candidates = getPlacementOrder(input.preferredPlacement ?? 'above', catBounds, input.screenWorkArea).map(
    (placement) => {
      const unclamped = getCandidatePosition(placement, catBounds, input.overlaySize, gap);
      const clamped = clampToWorkArea(unclamped, input.overlaySize, input.screenWorkArea, screenMargin);
      const candidateRect = { ...clamped, ...input.overlaySize };

      return {
        placement,
        x: clamped.x,
        y: clamped.y,
        overlapArea: getOverlapArea(candidateRect, catBounds),
        overflowArea: getOverflowArea(candidateRect, input.screenWorkArea, screenMargin),
        preferredPenalty: placement === input.preferredPlacement ? 0 : 1
      };
    }
  );

  const best = candidates.sort((a, b) => {
    if (a.overlapArea !== b.overlapArea) {
      return a.overlapArea - b.overlapArea;
    }

    if (a.overflowArea !== b.overflowArea) {
      return a.overflowArea - b.overflowArea;
    }

    return a.preferredPenalty - b.preferredPenalty;
  })[0];

  return {
    placement: best.placement,
    x: Math.round(best.x - input.petWindowBounds.x),
    y: Math.round(best.y - input.petWindowBounds.y)
  };
}

function getCatScreenBounds(windowBounds: OverlayRect, metrics: PetStageMetrics): OverlayRect {
  return {
    x: windowBounds.x + metrics.paddingX,
    y: windowBounds.y + metrics.paddingTop,
    width: metrics.spriteSize,
    height: metrics.spriteSize
  };
}

function getPlacementOrder(
  preferredPlacement: OverlayPlacement,
  catBounds: OverlayRect,
  workArea: OverlayRect
): OverlayPlacement[] {
  const horizontalFallback = catBounds.x + catBounds.width / 2 < workArea.x + workArea.width / 2 ? 'right' : 'left';
  const sideFallback = horizontalFallback === 'right' ? 'left' : 'right';

  if (preferredPlacement === 'above') {
    return ['above', 'below', horizontalFallback, sideFallback];
  }

  if (preferredPlacement === 'below') {
    return ['below', 'above', horizontalFallback, sideFallback];
  }

  return [preferredPlacement, preferredPlacement === 'left' ? 'right' : 'left', 'above', 'below'];
}

function getCandidatePosition(
  placement: OverlayPlacement,
  catBounds: OverlayRect,
  overlaySize: OverlaySize,
  gap: number
): Pick<OverlayRect, 'x' | 'y'> {
  if (placement === 'above') {
    return {
      x: catBounds.x + catBounds.width / 2 - overlaySize.width / 2,
      y: catBounds.y - overlaySize.height - gap
    };
  }

  if (placement === 'below') {
    return {
      x: catBounds.x + catBounds.width / 2 - overlaySize.width / 2,
      y: catBounds.y + catBounds.height + gap
    };
  }

  if (placement === 'left') {
    return {
      x: catBounds.x - overlaySize.width - gap,
      y: catBounds.y + catBounds.height / 2 - overlaySize.height / 2
    };
  }

  return {
    x: catBounds.x + catBounds.width + gap,
    y: catBounds.y + catBounds.height / 2 - overlaySize.height / 2
  };
}

function clampToWorkArea(
  position: Pick<OverlayRect, 'x' | 'y'>,
  overlaySize: OverlaySize,
  workArea: OverlayRect,
  margin: number
): Pick<OverlayRect, 'x' | 'y'> {
  return {
    x: clamp(position.x, workArea.x + margin, workArea.x + workArea.width - overlaySize.width - margin),
    y: clamp(position.y, workArea.y + margin, workArea.y + workArea.height - overlaySize.height - margin)
  };
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) {
    return min;
  }

  return Math.min(max, Math.max(min, value));
}

function getOverlapArea(a: OverlayRect, b: OverlayRect): number {
  const overlapWidth = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const overlapHeight = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return overlapWidth * overlapHeight;
}

function getOverflowArea(rect: OverlayRect, workArea: OverlayRect, margin: number): number {
  const safeArea = {
    x: workArea.x + margin,
    y: workArea.y + margin,
    width: workArea.width - margin * 2,
    height: workArea.height - margin * 2
  };
  const overflowX = Math.max(0, safeArea.x - rect.x) + Math.max(0, rect.x + rect.width - (safeArea.x + safeArea.width));
  const overflowY =
    Math.max(0, safeArea.y - rect.y) + Math.max(0, rect.y + rect.height - (safeArea.y + safeArea.height));

  return overflowX * rect.height + overflowY * rect.width;
}
