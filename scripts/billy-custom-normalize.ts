/** Mechanical atlas preparation only: crop, translate, and uniformly scale generated source pixels. */
export interface CustomAnimationInput {
  source: string;
  columns: number;
  rows: number;
  /** Optional source crop for every grid cell when generated gutters are not perfectly regular. */
  cells?: AlphaBounds[];
  indices?: number[];
  frameDurationsMs?: number[];
  registration?: 'cell' | 'fixed';
  /** Fixed source coordinates relative to each crop; never inferred from the moving silhouette. */
  sourceAnchor?: { x: number; y: number };
  /** Destination anchor in the 512px frame. Defaults to the center. */
  targetAnchor?: { x: number; y: number };
  /** Used only to locate the artwork, never to remove or change source alpha. */
  registrationAlphaThreshold?: number;
  contentSize?: number;
  label?: string;
  description?: string;
}

export interface AlphaBounds { x: number; y: number; width: number; height: number }

export interface NormalizedAnimation {
  sourceWidth: number;
  sourceHeight: number;
  frameWidth: number;
  frameHeight: number;
  columns: number;
  rows: number;
  scale: number;
  sourceFrameIndices: number[];
  sourceRects: AlphaBounds[];
  sourceAlphaBounds: AlphaBounds[];
  registrationBounds: AlphaBounds[];
  alphaBounds: AlphaBounds[];
  frameHashes: string[];
  sheet: string;
  thumbnail: string;
}

/** Self-contained so Electron can run it inside its isolated Chromium renderer. */
export async function normalizeCustomAnimation(base64: string, input: CustomAnimationInput,
  thumbnailFrame = 0): Promise<NormalizedAnimation> {
  const frameSize = 512;
  const image = new Image();
  image.src = `data:image/png;base64,${base64}`;
  await image.decode();
  if (image.naturalWidth < input.columns || image.naturalHeight < input.rows) {
    throw new Error('Source image dimensions are smaller than the declared grid.');
  }
  const source = document.createElement('canvas');
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const sourceContext = source.getContext('2d', { willReadFrequently: true })!;
  sourceContext.drawImage(image, 0, 0);
  const indices = input.indices ?? Array.from({ length: input.columns * input.rows }, (_, index) => index);
  const cells = indices.map((index) => {
    if (input.cells) return input.cells[index];
    // Rounded boundaries retain every source pixel, even when the image is not evenly divisible.
    const x = Math.round((index % input.columns) * source.width / input.columns);
    const y = Math.round(Math.floor(index / input.columns) * source.height / input.rows);
    const right = Math.round(((index % input.columns) + 1) * source.width / input.columns);
    const bottom = Math.round((Math.floor(index / input.columns) + 1) * source.height / input.rows);
    return { x, y, width: right - x, height: bottom - y };
  });
  if (cells.some((cell) => cell.x + cell.width > source.width || cell.y + cell.height > source.height)) {
    throw new Error('A source crop extends beyond the PNG dimensions.');
  }
  function bounds(pixels: Uint8ClampedArray, width: number, height: number, label: string, threshold = 1): AlphaBounds {
    let minX = width, minY = height, maxX = -1, maxY = -1, transparentPixels = 0;
    for (let pixel = 0; pixel < width * height; pixel++) {
      const alpha = pixels[pixel * 4 + 3];
      if (!alpha) transparentPixels++;
      if (alpha < threshold) continue;
      minX = Math.min(minX, pixel % width);
      minY = Math.min(minY, Math.floor(pixel / width));
      maxX = Math.max(maxX, pixel % width);
      maxY = Math.max(maxY, Math.floor(pixel / width));
    }
    if (maxX < 0) throw new Error(`${label} is empty.`);
    if (transparentPixels / (width * height) < 0.05) {
      throw new Error(`${label} lacks a transparent background. Regenerate it with transparency.`);
    }
    return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  }
  const sourceAlphaBounds = cells.map((cell, index) => bounds(
    sourceContext.getImageData(cell.x, cell.y, cell.width, cell.height).data,
    cell.width, cell.height, `Source frame ${indices[index]}`,
  ));
  const threshold = input.registrationAlphaThreshold ?? 1;
  const registrationBounds = threshold === 1 ? sourceAlphaBounds : cells.map((cell, index) => bounds(
    sourceContext.getImageData(cell.x, cell.y, cell.width, cell.height).data,
    cell.width, cell.height, `Registration frame ${indices[index]}`, threshold,
  ));
  // One scale and a fixed crop/anchor registration preserve genuine drawn motion.
  // Measuring each silhouette to center it would erase a lean or move the body as its paws move.
  const sourceExtent = Math.max(...cells.flatMap((cell) => [cell.width, cell.height]));
  const scale = (input.contentSize ?? 440) / sourceExtent;
  const columns = Math.min(4, indices.length);
  const rows = Math.ceil(indices.length / columns);
  const sheet = document.createElement('canvas');
  sheet.width = columns * frameSize;
  sheet.height = rows * frameSize;
  const context = sheet.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  const alphaBounds: AlphaBounds[] = [];
  const frameHashes: string[] = [];
  for (let index = 0; index < cells.length; index++) {
    const cell = cells[index];
    const x = (index % columns) * frameSize;
    const y = Math.floor(index / columns) * frameSize;
    const sourceAnchor = input.registration === 'fixed'
      ? input.sourceAnchor! : { x: cell.width / 2, y: cell.height / 2 };
    const targetAnchor = input.targetAnchor ?? { x: frameSize / 2, y: frameSize / 2 };
    const left = targetAnchor.x - sourceAnchor.x * scale;
    const top = targetAnchor.y - sourceAnchor.y * scale;
    // Clip only to the destination frame to prevent neighboring cells from bleeding into it.
    context.save();
    context.beginPath();
    context.rect(x, y, frameSize, frameSize);
    context.clip();
    context.drawImage(source, cell.x, cell.y, cell.width, cell.height,
      x + left, y + top, cell.width * scale, cell.height * scale);
    context.restore();
    const pixels = context.getImageData(x, y, frameSize, frameSize).data;
    const occupiedOutput = bounds(pixels, frameSize, frameSize, `Prepared frame ${index}`);
    const visibleOutput = threshold === 1 ? occupiedOutput : bounds(pixels, frameSize, frameSize,
      `Visible prepared frame ${index}`, threshold);
    if (visibleOutput.x < 12 || visibleOutput.y < 12 ||
      visibleOutput.x + visibleOutput.width > frameSize - 12 ||
      visibleOutput.y + visibleOutput.height > frameSize - 12) {
      throw new Error(`Prepared frame ${index} needs more margin; lower contentSize or adjust baseline.`);
    }
    alphaBounds.push(occupiedOutput);
    // Short pixel fingerprints make duplicate poses visible without affecting the image.
    let fingerprint = 2166136261;
    for (const value of pixels) fingerprint = Math.imul(fingerprint ^ value, 16777619) >>> 0;
    frameHashes.push(fingerprint.toString(16).padStart(8, '0'));
  }
  const thumbnail = document.createElement('canvas');
  thumbnail.width = thumbnail.height = frameSize;
  thumbnail.getContext('2d')!.drawImage(sheet, (thumbnailFrame % columns) * frameSize,
    Math.floor(thumbnailFrame / columns) * frameSize, frameSize, frameSize, 0, 0, frameSize, frameSize);
  return {
    sourceWidth: source.width, sourceHeight: source.height, frameWidth: frameSize, frameHeight: frameSize,
    columns, rows, scale, sourceFrameIndices: indices, sourceRects: cells,
    sourceAlphaBounds, registrationBounds, alphaBounds, frameHashes,
    sheet: sheet.toDataURL('image/png').split(',')[1],
    thumbnail: thumbnail.toDataURL('image/png').split(',')[1],
  };
}
