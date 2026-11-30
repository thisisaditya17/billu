import assert from 'node:assert/strict';
import test from 'node:test';
import { computeOverlayPlacement, type OverlayRect, type OverlaySize } from '../src/shared/overlayPlacement';
import { getPetStageMetrics, MAX_PET_OVERLAY_WIDTH, PET_OVERLAY_MARGIN } from '../src/shared/petStage';

const overlap = (a: OverlayRect, b: OverlayRect) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

function assertInside(rect: OverlayRect, container: OverlayRect) {
  assert.ok(rect.x >= container.x + PET_OVERLAY_MARGIN, 'left remains visible');
  assert.ok(rect.y >= container.y + PET_OVERLAY_MARGIN, 'top remains visible');
  assert.ok(rect.x + rect.width <= container.x + container.width - PET_OVERLAY_MARGIN, 'right remains visible');
  assert.ok(rect.y + rect.height <= container.y + container.height - PET_OVERLAY_MARGIN, 'bottom remains visible');
}

test('a 160px cat at the left edge keeps its full reminder inside the native canvas', () => {
  const metrics = getPetStageMetrics(160);
  const window = { x: -metrics.paddingX, y: 0, width: metrics.windowWidth, height: metrics.windowHeight };
  const screen = { x: 0, y: 0, width: 1440, height: 900 };
  const placement = computeOverlayPlacement({ petWindowBounds: window, petStageMetrics: metrics,
    screenWorkArea: screen, overlaySize: { width: 260, height: 160 } });
  const actual = { x: window.x + placement.x, y: window.y + placement.y, width: 260, height: 160 };
  assert.equal(metrics.spriteSize, 160);
  assert.equal(metrics.spriteScale, 160 / 256);
  assert.equal(metrics.paddingX, 136);
  assert.equal(metrics.windowWidth, 432);
  assert.equal(actual.x, 8);
  assertInside(actual, window);
  assertInside(actual, screen);
  assert.equal(overlap(actual, { x: 0, y: metrics.paddingTop, width: 160, height: 160 }), 0);
});

test('normal reminders and the maximum overlay width fit all corners and edges at every supported size', () => {
  const workAreas = [
    { x: 0, y: 0, width: 1440, height: 900 },
    { x: -1512, y: -160, width: 1512, height: 982 },
    { x: 1920, y: 120, width: 1024, height: 768 }
  ];
  const overlaySizes: OverlaySize[] = [{ width: 260, height: 160 }, { width: 280, height: 180 },
    { width: 280, height: 280 }, { width: 280, height: 420 }, { width: 280, height: 1400 }];
  for (const petSize of [160, 200, 256, 320]) for (const screen of workAreas) {
    const metrics = getPetStageMetrics(petSize);
    for (const xRatio of [0, 0.5, 1]) for (const yRatio of [0, 0.5, 1]) {
      const cat = { x: screen.x + Math.round((screen.width - petSize) * xRatio),
        y: screen.y + Math.round((screen.height - petSize) * yRatio), width: petSize, height: petSize };
      const window = { x: cat.x - metrics.paddingX, y: cat.y - metrics.paddingTop,
        width: metrics.windowWidth, height: metrics.windowHeight };
      for (const size of overlaySizes) {
        const placement = computeOverlayPlacement({ petWindowBounds: window, petStageMetrics: metrics,
          screenWorkArea: screen, overlaySize: size });
        const fitted = { x: window.x + placement.x, y: window.y + placement.y,
          width: Math.min(size.width, placement.maxWidth), height: Math.min(size.height, placement.maxHeight) };
        assert.equal(fitted.width, size.width, 'Supported overlay widths never need horizontal cropping');
        assertInside(fitted, window);
        assertInside(fitted, screen);
        if (size.height <= 180) assert.equal(overlap(fitted, cat), 0, 'Ordinary alerts never cover the cat');
        const minX = Math.max(window.x, screen.x) + PET_OVERLAY_MARGIN;
        const minY = Math.max(window.y, screen.y) + PET_OVERLAY_MARGIN;
        const maxX = minX + placement.maxWidth - fitted.width;
        const maxY = minY + placement.maxHeight - fitted.height;
        const minimumOverlap = Math.min(...[minX, maxX].flatMap((x) => [minY, maxY].map((y) => overlap({ ...fitted, x, y }, cat))));
        assert.ok(overlap(fitted, cat) <= minimumOverlap, 'Tall stacks minimize unavoidable overlap within the available canvas');
      }
    }
  }
});

test('placement retains the preferred centered side when it fits and flips at screen boundaries', () => {
  const metrics = getPetStageMetrics(256);
  const screen = { x: 0, y: 0, width: 1440, height: 1000 };
  const window = { x: 500 - metrics.paddingX, y: 350 - metrics.paddingTop,
    width: metrics.windowWidth, height: metrics.windowHeight };
  const above = computeOverlayPlacement({ petWindowBounds: window, petStageMetrics: metrics,
    screenWorkArea: screen, overlaySize: { width: 260, height: 160 }, preferredPlacement: 'above' });
  assert.equal(above.placement, 'above');
  assert.equal(above.x + window.x + 130, 628, 'The alert remains centered on the existing cat center');
  assert.equal(above.y + window.y, 180);
  const top = computeOverlayPlacement({ petWindowBounds: { ...window, y: -metrics.paddingTop }, petStageMetrics: metrics,
    screenWorkArea: screen, overlaySize: { width: 280, height: 180 }, preferredPlacement: 'above' });
  assert.equal(top.placement, 'below');
});

test('oversized stacks expose a bounded scroll viewport while padding supports a full 280px error stack', () => {
  const metrics = getPetStageMetrics(160);
  assert.ok(metrics.paddingTop >= 280 + 10 + PET_OVERLAY_MARGIN);
  assert.ok(metrics.paddingBottom >= 280 + 10 + PET_OVERLAY_MARGIN);
  assert.ok(metrics.spriteSize + metrics.paddingX - PET_OVERLAY_MARGIN * 2 >= MAX_PET_OVERLAY_WIDTH);
  const window = { x: -metrics.paddingX, y: -metrics.paddingTop, width: metrics.windowWidth, height: metrics.windowHeight };
  const screen = { x: 0, y: 0, width: 800, height: 600 };
  const placement = computeOverlayPlacement({ petWindowBounds: window, petStageMetrics: metrics,
    screenWorkArea: screen, overlaySize: { width: 280, height: 1200 } });
  assert.equal(placement.maxWidth, 280);
  assert.equal(placement.maxHeight, 444);
  assertInside({ x: window.x + placement.x, y: window.y + placement.y, width: 280, height: placement.maxHeight }, window);
  assertInside({ x: window.x + placement.x, y: window.y + placement.y, width: 280, height: placement.maxHeight }, screen);
});
