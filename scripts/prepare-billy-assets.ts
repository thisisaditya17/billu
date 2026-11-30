/** Run from the repository root: node --import tsx scripts/prepare-billy-assets.ts */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SOURCE_URL = 'https://emoji.slack-edge.com/T0B43PPTDK9/cat_dance/d4767feaa3f7ebaf.gif';
const LOGICAL_CANVAS_SIZE = 256;
const LOGICAL_CONTENT_SIZE = 200;
const PIXEL_RATIO = 2;
const CANVAS_SIZE = LOGICAL_CANVAS_SIZE * PIXEL_RATIO;
const CONTENT_SIZE = LOGICAL_CONTENT_SIZE * PIXEL_RATIO;
const COLUMNS = 6;
const NEUTRAL_FRAME = 4;

interface DecodedPack {
  width: number;
  height: number;
  frameDurationsMs: number[];
  alphaBounds: Array<{ x: number; y: number; width: number; height: number }>;
  sheet: string;
  thumbnail: string;
}

/** Runs in an isolated Chromium renderer; only decodes and uniformly scales source pixels. */
async function decodeGif(base64: string, canvasSize: number, contentSize: number,
  columns: number, neutralFrame: number, pixelRatio: number): Promise<DecodedPack> {
  interface Decoder {
    completed: Promise<void>;
    tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } };
    decode(options: { frameIndex: number }): Promise<{ image: VideoFrame }>;
    close(): void;
  }
  const ImageDecoder = (globalThis as typeof globalThis & {
    ImageDecoder: new (options: { data: Uint8Array; type: string }) => Decoder;
  }).ImageDecoder;
  if (!ImageDecoder) throw new Error('This Electron version does not support ImageDecoder.');
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  const decoder = new ImageDecoder({ data: bytes, type: 'image/gif' });
  await decoder.tracks.ready;
  await decoder.completed;
  const frameCount = decoder.tracks.selectedTrack?.frameCount;
  if (!frameCount) throw new Error('The GIF contains no decodable animation frames.');
  const sheet = document.createElement('canvas');
  sheet.width = columns * canvasSize;
  sheet.height = Math.ceil(frameCount / columns) * canvasSize;
  // Alpha validation reads each frame; select one raster path up front for repeatable output.
  const context = sheet.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  const thumbnail = document.createElement('canvas');
  thumbnail.width = thumbnail.height = canvasSize;
  const thumbnailContext = thumbnail.getContext('2d', { willReadFrequently: true })!;
  thumbnailContext.imageSmoothingEnabled = true;
  thumbnailContext.imageSmoothingQuality = 'high';
  const result: DecodedPack = { width: 0, height: 0, frameDurationsMs: [], alphaBounds: [], sheet: '', thumbnail: '' };
  try {
    for (let index = 0; index < frameCount; index++) {
      const { image } = await decoder.decode({ frameIndex: index });
      try {
        result.width = image.displayWidth;
        result.height = image.displayHeight;
        if (!image.duration || image.duration <= 0) throw new Error(`Missing duration for frame ${index}.`);
        result.frameDurationsMs.push(image.duration / 1000);
        const scale = contentSize / Math.max(result.width, result.height);
        const width = result.width * scale;
        const height = result.height * scale;
        const left = (canvasSize - width) / 2;
        const top = (canvasSize - height) / 2;
        const x = (index % columns) * canvasSize;
        const y = Math.floor(index / columns) * canvasSize;
        context.drawImage(image, x + left, y + top, width, height);
        if (index === neutralFrame) {
          thumbnailContext.drawImage(sheet, x, y, canvasSize, canvasSize, 0, 0, canvasSize, canvasSize);
        }
        const pixels = context.getImageData(x, y, canvasSize, canvasSize).data;
        let minX = canvasSize, minY = canvasSize, maxX = -1, maxY = -1;
        for (let pixel = 0; pixel < canvasSize * canvasSize; pixel++) {
          if (pixels[pixel * 4 + 3] === 0) continue;
          minX = Math.min(minX, pixel % canvasSize);
          minY = Math.min(minY, Math.floor(pixel / canvasSize));
          maxX = Math.max(maxX, pixel % canvasSize);
          maxY = Math.max(maxY, Math.floor(pixel / canvasSize));
        }
        if (maxX < 0) throw new Error(`Frame ${index} is empty.`);
        const margin = 20 * pixelRatio;
        if (minX < margin || minY < margin || maxX >= canvasSize - margin || maxY >= canvasSize - margin) {
          throw new Error(`Frame ${index} leaves insufficient transform margin.`);
        }
        result.alphaBounds.push({ x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 });
      } finally { image.close(); }
    }
    result.sheet = sheet.toDataURL('image/png').split(',')[1];
    result.thumbnail = thumbnail.toDataURL('image/png').split(',')[1];
    return result;
  } finally { decoder.close(); }
}

async function prepare(): Promise<void> {
  const { app, BrowserWindow } = await import('electron');
  const root = process.env.BILLY_PREP_ROOT!;
  const temporary = process.env.BILLY_PREP_TEMP!;
  app.setPath('userData', path.join(temporary, 'profile'));
  await app.whenReady();
  app.dock?.hide();
  try {
    const pack = path.join(root, 'assets/billy_sprite_pack');
    const source = await readFile(path.join(pack, 'source.gif'));
    const html = path.join(temporary, 'decode.html');
    await writeFile(html, '<!doctype html><title>Billy asset preparation</title>');
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    await window.loadFile(html);
    // Decode straight into the backing resolution; never enlarge a previously prepared atlas.
    const args = [source.toString('base64'), CANVAS_SIZE, CONTENT_SIZE, COLUMNS, NEUTRAL_FRAME, PIXEL_RATIO];
    const decoded: DecodedPack = await window.webContents.executeJavaScript(`(${decodeGif.toString()})(...${JSON.stringify(args)})`);
    const frames = decoded.frameDurationsMs.length;
    const durationMs = decoded.frameDurationsMs.reduce((sum, duration) => sum + duration, 0);
    const metadata = {
      pet: { id: 'billy', displayName: 'Billy', description: 'The original rainbow-edged white dancing cat supplied by the user.' },
      source: {
        fileName: 'source.gif', url: SOURCE_URL,
        sha256: createHash('sha256').update(source).digest('hex'),
        width: decoded.width, height: decoded.height, frameCount: frames,
        frameDurationsMs: decoded.frameDurationsMs, durationMs,
      },
      preparation: {
        canvasSize: CANVAS_SIZE, contentSize: CONTENT_SIZE, scale: CONTENT_SIZE / Math.max(decoded.width, decoded.height),
        pixelRatio: PIXEL_RATIO, logicalCanvasSize: LOGICAL_CANVAS_SIZE, logicalContentSize: LOGICAL_CONTENT_SIZE,
        coordinateUnits: 'Backing pixels; divide dimensions and alphaBounds by pixelRatio for logical pixels.',
        interpolation: 'Chromium canvas high-quality uniform scaling',
        neutralFrameIndex: NEUTRAL_FRAME, alphaBounds: decoded.alphaBounds,
      },
      thumbnail: 'billy_thumbnail.png',
      animations: {
        dance: {
          spritesheet: 'spritesheets/dance_grid.png', frameWidth: CANVAS_SIZE, frameHeight: CANVAS_SIZE,
          pixelRatio: PIXEL_RATIO,
          frames, columns: COLUMNS, rows: Math.ceil(frames / COLUMNS),
          fps: frames / (durationMs / 1000), frameDurationsMs: decoded.frameDurationsMs, durationMs,
          loop: true, kind: 'loop', sourceFrameIndices: Array.from({ length: frames }, (_, index) => index),
        },
      },
    };
    await mkdir(path.join(pack, 'spritesheets'), { recursive: true });
    await writeFile(path.join(pack, 'spritesheets/dance_grid.png'), Buffer.from(decoded.sheet, 'base64'));
    await writeFile(path.join(pack, 'billy_thumbnail.png'), Buffer.from(decoded.thumbnail, 'base64'));
    await writeFile(path.join(pack, 'metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
    console.log(JSON.stringify({ source: metadata.source, canvasSize: CANVAS_SIZE, pixelRatio: PIXEL_RATIO, columns: COLUMNS,
      rows: metadata.animations.dance.rows, alphaBounds: decoded.alphaBounds }, null, 2));
    window.destroy();
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
}

async function launch(): Promise<void> {
  const root = process.cwd();
  const temporary = await mkdtemp(path.join(tmpdir(), 'billy-assets-'));
  try {
    const { build } = await import('esbuild');
    const entry = path.join(temporary, 'prepare.cjs');
    await build({ entryPoints: [path.join(root, 'scripts/prepare-billy-assets.ts')], outfile: entry,
      bundle: true, packages: 'external', platform: 'node', format: 'cjs' });
    const require = createRequire(path.join(root, 'package.json'));
    const electronPath: string = require('electron');
    const child = spawn(electronPath, [entry], { cwd: root, stdio: 'inherit',
      env: { ...process.env, BILLY_PREP_ROOT: root, BILLY_PREP_TEMP: temporary } });
    const code = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (exitCode) => resolve(exitCode ?? 1));
    });
    if (code !== 0) throw new Error(`Billy asset preparation failed with exit code ${code}.`);
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

void (process.versions.electron ? prepare() : launch()).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
