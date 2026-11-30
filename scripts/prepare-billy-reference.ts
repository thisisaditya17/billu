/** Extracts untouched GIF pixels and uses integer nearest-neighbour scaling for image-edit references. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const POSES = [0, 4, 8, 11, 15, 18, 23, 27];
const CELL = 256;
const SCALE = 2;
interface PixelSummary { count: number; meanRGB: number[]; medianRGB: number[]; }
interface ReferenceResult {
  files: Record<string, string>;
  width: number;
  height: number;
  frames: number[];
  neutralInterior: PixelSummary;
  neutralDark: PixelSummary;
  neutralCommonColors: Array<{ rgb: number[]; count: number }>;
  nativeBounds: Record<number, { x: number; y: number; width: number; height: number }>;
}

async function extract(base64: string, frames: number[], cell: number, scale: number): Promise<ReferenceResult> {
  interface Decoder {
    completed: Promise<void>;
    tracks: { ready: Promise<void> };
    decode(options: { frameIndex: number }): Promise<{ image: VideoFrame }>;
    close(): void;
  }
  const ImageDecoder = (globalThis as typeof globalThis & {
    ImageDecoder: new (options: { data: Uint8Array; type: string }) => Decoder;
  }).ImageDecoder;
  const decoder = new ImageDecoder({ data: Uint8Array.from(atob(base64), value => value.charCodeAt(0)), type: 'image/gif' });
  await decoder.tracks.ready;
  await decoder.completed;
  const canvas = (width: number, height: number): HTMLCanvasElement => {
    const element = document.createElement('canvas');
    element.width = width;
    element.height = height;
    return element;
  };
  const asPng = (element: HTMLCanvasElement): string => element.toDataURL('image/png').split(',')[1];
  const sheet = canvas(cell * 4, cell * 2);
  const template = canvas(cell * 4, cell * 4);
  const sheetContext = sheet.getContext('2d')!;
  const templateContext = template.getContext('2d')!;
  sheetContext.imageSmoothingEnabled = templateContext.imageSmoothingEnabled = false;
  const summary = (pixels: number[][]): PixelSummary => {
    const channels = [0, 1, 2].map(channel => pixels.map(pixel => pixel[channel]).sort((a, b) => a - b));
    return {
      count: pixels.length,
      meanRGB: channels.map(values => Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2))),
      medianRGB: channels.map(values => values[Math.floor(values.length / 2)]),
    };
  };
  const result: ReferenceResult = { files: {}, width: 0, height: 0, frames, neutralInterior: summary([[0, 0, 0]]),
    neutralDark: summary([[0, 0, 0]]), neutralCommonColors: [], nativeBounds: {} };
  try {
    for (const [index, frame] of frames.entries()) {
      const { image } = await decoder.decode({ frameIndex: frame });
      try {
        result.width = image.displayWidth;
        result.height = image.displayHeight;
        const native = canvas(result.width, result.height);
        const context = native.getContext('2d', { willReadFrequently: true })!;
        context.drawImage(image, 0, 0);
        result.files[`original-frame-${String(frame).padStart(2, '0')}-native.png`] = asPng(native);
        const placement = [(cell - result.width * scale) / 2, (cell - result.height * scale) / 2];
        const large = canvas(cell, cell);
        const largeContext = large.getContext('2d')!;
        largeContext.imageSmoothingEnabled = false;
        largeContext.drawImage(native, placement[0], placement[1], result.width * scale, result.height * scale);
        result.files[`original-frame-${String(frame).padStart(2, '0')}-2x.png`] = asPng(large);
        sheetContext.drawImage(large, (index % 4) * cell, Math.floor(index / 4) * cell);
        const pixels = context.getImageData(0, 0, result.width, result.height).data;
        let minX = result.width, minY = result.height, maxX = -1, maxY = -1;
        const interior: number[][] = [], dark: number[][] = [];
        const colors = new Map<string, number>();
        for (let pixel = 0; pixel < result.width * result.height; pixel++) {
          if (pixels[pixel * 4 + 3] === 0) continue;
          minX = Math.min(minX, pixel % result.width);
          minY = Math.min(minY, Math.floor(pixel / result.width));
          maxX = Math.max(maxX, pixel % result.width);
          maxY = Math.max(maxY, Math.floor(pixel / result.width));
          const rgb = Array.from(pixels.slice(pixel * 4, pixel * 4 + 3));
          const key = rgb.join(',');
          colors.set(key, (colors.get(key) ?? 0) + 1);
          if (Math.min(...rgb) >= 185) interior.push(rgb);
          if (Math.max(...rgb) <= 110) dark.push(rgb);
        }
        result.nativeBounds[frame] = { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
        if (frame === 4) {
          result.neutralInterior = summary(interior);
          result.neutralDark = summary(dark);
          result.neutralCommonColors = [...colors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
            .map(([color, count]) => ({ rgb: color.split(',').map(Number), count }));
          for (let copy = 0; copy < 16; copy++) templateContext.drawImage(large, (copy % 4) * cell, Math.floor(copy / 4) * cell);
        }
      } finally { image.close(); }
    }
    result.files['original-poses-4x2.png'] = asPng(sheet);
    result.files['original-neutral-edit-template-4x4.png'] = asPng(template);
    return result;
  } finally { decoder.close(); }
}

async function prepare(): Promise<void> {
  const { app, BrowserWindow } = await import('electron');
  const root = process.env.BILLY_REFERENCE_ROOT!;
  const temporary = process.env.BILLY_REFERENCE_TEMP!;
  app.setPath('userData', path.join(temporary, 'profile'));
  await app.whenReady();
  app.dock?.hide();
  try {
    const pack = path.join(root, 'assets/billy_sprite_pack');
    const source = await readFile(path.join(pack, 'source.gif'));
    const html = path.join(temporary, 'reference.html');
    await writeFile(html, '<!doctype html><title>Billy original reference extraction</title>');
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    await window.loadFile(html);
    const result: ReferenceResult = await window.webContents.executeJavaScript(
      `(${extract.toString()})(...${JSON.stringify([source.toString('base64'), POSES, CELL, SCALE])})`);
    const output = path.join(pack, 'references');
    await mkdir(output, { recursive: true });
    for (const [file, base64] of Object.entries(result.files)) await writeFile(path.join(output, file), Buffer.from(base64, 'base64'));
    const { files, ...measurements } = result;
    const metadata = { source: 'assets/billy_sprite_pack/source.gif', sourceSha256: createHash('sha256').update(source).digest('hex'),
      process: 'Native source GIF frame extraction only; integer 2x nearest-neighbour enlargement; no redraw, filtering, or distortion.',
      cellSize: CELL, scale: SCALE, neutralFrame: 4, templateSize: [CELL * 4, CELL * 4], contactSheetSize: [CELL * 4, CELL * 2],
      nativePlacementAt2x: [(CELL - result.width * SCALE) / 2, (CELL - result.height * SCALE) / 2],
      metricDefinitions: { interior: 'Opaque native pixels with every RGB channel >=185.', dark: 'Opaque native pixels with every RGB channel <=110.' },
      ...measurements, files: Object.keys(files) };
    await writeFile(path.join(output, 'original-reference-metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
    console.log(JSON.stringify(metadata, null, 2));
    window.destroy();
    app.quit();
  } catch (error) { console.error(error); app.exit(1); }
}

async function launch(): Promise<void> {
  const root = process.cwd();
  const temporary = await mkdtemp(path.join(tmpdir(), 'billy-reference-'));
  try {
    const { build } = await import('esbuild');
    const entry = path.join(temporary, 'prepare.cjs');
    await build({ entryPoints: [path.join(root, 'scripts/prepare-billy-reference.ts')], outfile: entry,
      bundle: true, packages: 'external', platform: 'node', format: 'cjs' });
    const electronPath: string = createRequire(path.join(root, 'package.json'))('electron');
    const child = spawn(electronPath, [entry], { cwd: root, stdio: 'inherit',
      env: { ...process.env, BILLY_REFERENCE_ROOT: root, BILLY_REFERENCE_TEMP: temporary } });
    const code = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', exitCode => resolve(exitCode ?? 1));
    });
    if (code !== 0) throw new Error(`Billy reference extraction failed with exit code ${code}.`);
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

void (process.versions.electron ? prepare() : launch()).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
