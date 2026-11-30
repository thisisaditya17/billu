/** Stage: <config.json> [--output <directory>]. After visual review: --publish <staged-directory>. */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, cp, mkdtemp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { normalizeCustomAnimation, type CustomAnimationInput, type NormalizedAnimation } from './billy-custom-normalize';

interface CustomPackInput {
  description?: string;
  restPose?: { animation: string; frame: number };
  animations: Record<string, CustomAnimationInput>;
}

const timestamp = (): string => new Date().toISOString().replace(/[:.]/g, '-');
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const exists = async (file: string): Promise<boolean> => access(file).then(() => true, () => false);

function validateConfig(config: CustomPackInput): void {
  if (!config.animations || !Object.keys(config.animations).length) throw new Error('The config needs animations.');
  if (config.restPose) {
    const rest = config.restPose;
    const animation = config.animations[rest.animation];
    if (!animation || !Number.isInteger(rest.frame) || rest.frame < 0 ||
      rest.frame >= (animation.indices?.length ?? animation.columns * animation.rows)) {
      throw new Error('restPose must name an imported animation and one of its prepared frame indices.');
    }
  }
  for (const [id, animation] of Object.entries(config.animations)) {
    if (!/^[a-z][a-z0-9_-]*$/.test(id)) throw new Error(`Invalid animation id: ${id}`);
    if (!animation.source || path.extname(animation.source).toLowerCase() !== '.png') {
      throw new Error(`${id} needs a source PNG.`);
    }
    if (![animation.columns, animation.rows].every((value) => Number.isInteger(value) && value >= 1 && value <= 16)) {
      throw new Error(`${id} needs positive integer grid dimensions no greater than 16.`);
    }
    const capacity = animation.columns * animation.rows;
    if (animation.cells && (animation.cells.length !== capacity || animation.cells.some((cell) =>
      ![cell.x, cell.y, cell.width, cell.height].every(Number.isInteger) || cell.x < 0 || cell.y < 0 ||
      cell.width < 1 || cell.height < 1))) {
      throw new Error(`${id} cells must contain a valid integer source crop for every grid position.`);
    }
    if (animation.indices && (!animation.indices.length || animation.indices.some((index) =>
      !Number.isInteger(index) || index < 0 || index >= capacity))) {
      throw new Error(`${id} has frame indices outside its grid.`);
    }
    if (animation.frameDurationsMs && (animation.frameDurationsMs.length !== (animation.indices?.length ?? capacity) ||
      animation.frameDurationsMs.some((duration) => !Number.isFinite(duration) || duration < 20 || duration > 2000))) {
      throw new Error(`${id} needs one duration from 20–2000ms for each selected frame.`);
    }
    if (animation.registration && !['cell', 'fixed'].includes(animation.registration)) {
      throw new Error(`${id} registration must be cell or fixed; silhouette-following baseline registration is disabled.`);
    }
    if (animation.registration === 'fixed' && !animation.sourceAnchor) {
      throw new Error(`${id} fixed registration requires a sourceAnchor shared by every frame.`);
    }
    for (const anchor of [animation.sourceAnchor, animation.targetAnchor]) {
      if (anchor && ![anchor.x, anchor.y].every(Number.isFinite)) throw new Error(`${id} anchors must be finite coordinates.`);
    }
    if (animation.registrationAlphaThreshold !== undefined && (!Number.isInteger(animation.registrationAlphaThreshold) ||
      animation.registrationAlphaThreshold < 1 || animation.registrationAlphaThreshold > 255)) {
      throw new Error(`${id} registrationAlphaThreshold must be 1–255.`);
    }
    if (animation.contentSize !== undefined && (!Number.isFinite(animation.contentSize) ||
      animation.contentSize < 100 || animation.contentSize > 480)) throw new Error(`${id} contentSize must be 100–480.`);
  }
}

async function prepare(): Promise<void> {
  const { app, BrowserWindow } = await import('electron');
  const temporary = process.env.BILLY_CUSTOM_TEMP!;
  const configPath = process.env.BILLY_CUSTOM_CONFIG!;
  const config: CustomPackInput = JSON.parse(await readFile(configPath, 'utf8'));
  validateConfig(config);
  app.setPath('userData', path.join(temporary, 'profile'));
  await app.whenReady();
  app.dock?.hide();
  try {
    const pack = process.env.BILLY_CUSTOM_OUTPUT!;
    const html = path.join(temporary, 'normalize.html');
    await writeFile(html, '<!doctype html><title>Billy custom asset preparation</title>');
    const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
    await window.loadFile(html);
    const animations: Record<string, object> = {};
    const sources: Record<string, object> = {};
    // Prepare all sheets before replacing any output, so invalid input cannot leave a half-updated pack.
    const files: Array<{ file: string; bytes: Buffer }> = [];
    for (const [id, input] of Object.entries(config.animations)) {
      const source = await readFile(path.resolve(path.dirname(configPath), input.source));
      const args = [source.toString('base64'), input, config.restPose?.animation === id ? config.restPose.frame : 0];
      const decoded: NormalizedAnimation = await window.webContents.executeJavaScript(
        `(${normalizeCustomAnimation.toString()})(...${JSON.stringify(args)})`,
      );
      const frameDurationsMs = input.frameDurationsMs ?? decoded.sourceFrameIndices.map(() => 100);
      const durationMs = frameDurationsMs.reduce((sum, duration) => sum + duration, 0);
      const frames = frameDurationsMs.length;
      const sheetFile = `spritesheets/${id}_grid.png`;
      files.push({ file: `source/${id}.png`, bytes: source });
      const preparedSheet = Buffer.from(decoded.sheet, 'base64');
      files.push({ file: sheetFile, bytes: preparedSheet });
      if (config.restPose?.animation === id) {
        files.push({ file: 'billy_thumbnail.png', bytes: Buffer.from(decoded.thumbnail, 'base64') });
      }
      sources[id] = {
        fileName: `custom/source/${id}.png`, sha256: sha256(source),
        width: decoded.sourceWidth, height: decoded.sourceHeight, columns: input.columns, rows: input.rows,
        sourceFrameIndices: decoded.sourceFrameIndices, sourceRects: decoded.sourceRects, alphaBounds: decoded.sourceAlphaBounds,
        registrationBounds: decoded.registrationBounds, registrationAlphaThreshold: input.registrationAlphaThreshold ?? 1,
        registration: input.registration ?? 'cell', scale: decoded.scale,
        contentSize: input.contentSize ?? 440,
        ...(input.sourceAnchor ? { sourceAnchor: input.sourceAnchor } : {}),
        ...(input.targetAnchor ? { targetAnchor: input.targetAnchor } : {}),
      };
      animations[id] = {
        spritesheet: `custom/${sheetFile}`, frameWidth: decoded.frameWidth, frameHeight: decoded.frameHeight, pixelRatio: 2,
        frames, columns: decoded.columns, rows: decoded.rows, fps: frames / (durationMs / 1000),
        frameDurationsMs, durationMs, loop: false, kind: 'reaction',
        sourceFrameIndices: decoded.sourceFrameIndices, alphaBounds: decoded.alphaBounds,
        frameHashes: decoded.frameHashes, preparedSha256: sha256(preparedSheet),
        ...(input.label ? { label: input.label } : {}),
        ...(input.description ? { description: input.description } : {}),
      };
      console.log(`${id}: ${frames} frames; ${new Set(decoded.frameHashes).size} unique pixel poses; ` +
        `${decoded.sourceWidth}×${decoded.sourceHeight} source; ${durationMs}ms`);
    }
    const metadata = {
      petId: 'billy', description: config.description ?? 'Custom Billy interaction poses generated from the supplied character reference.',
      preparation: {
        formatVersion: 2, canvasSize: 512, pixelRatio: 2, logicalCanvasSize: 256,
        operations: ['grid crop', 'translation', 'uniform sequence scaling'],
        interpolation: 'Chromium canvas high-quality uniform scaling',
        transparency: 'Source alpha preserved; no background removal, painting, or sharpening.',
        coordinateUnits: 'Backing pixels; divide dimensions and alphaBounds by pixelRatio for logical pixels.',
      },
      sources, animations,
      ...(config.restPose ? { restPose: config.restPose, thumbnail: 'custom/billy_thumbnail.png' } : {}),
    };
    for (const { file, bytes } of files) {
      await mkdir(path.dirname(path.join(pack, file)), { recursive: true });
      await writeFile(path.join(pack, file), bytes);
    }
    await writeFile(path.join(pack, 'metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
    const replayConfig = { ...config, animations: Object.fromEntries(Object.entries(config.animations)
      .map(([id, input]) => [id, { ...input, source: `source/${id}.png` }])) };
    await writeFile(path.join(pack, 'import-config.json'), `${JSON.stringify(replayConfig, null, 2)}\n`);
    await writeFile(path.join(pack, 'manifest.json'), `${JSON.stringify({
      formatVersion: 2, files: Object.fromEntries(await Promise.all([...files.map(({ file }) => file),
        'metadata.json', 'import-config.json'].map(async (file) => [file, sha256(await readFile(path.join(pack, file)))]))),
    }, null, 2)}\n`);
    console.log(`Staged Billy pack: ${pack}\nReview the frames before publishing this directory.`);
    window.destroy();
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
}

/** Promote exactly the reviewed bytes, with a recoverable copy of all old artwork and documentation. */
async function publish(root: string, argument: string): Promise<void> {
  const stage = path.resolve(argument);
  const pack = path.join(root, 'assets/billy_sprite_pack/custom');
  if (stage === pack || stage.startsWith(`${pack}${path.sep}`)) throw new Error('Publish requires a separate staged directory.');
  const manifest = JSON.parse(await readFile(path.join(stage, 'manifest.json'), 'utf8')) as {
    formatVersion: number; files: Record<string, string>;
  };
  if (manifest.formatVersion !== 2 || !manifest.files['metadata.json'] || !manifest.files['import-config.json']) {
    throw new Error('This is not a reviewed-frame importer staging directory.');
  }
  for (const [file, hash] of Object.entries(manifest.files)) {
    const absolute = path.resolve(stage, file);
    if (!absolute.startsWith(`${stage}${path.sep}`) || sha256(await readFile(absolute)) !== hash) {
      throw new Error(`Staged file changed or is invalid: ${file}. Restage and review before publishing.`);
    }
  }
  const metadata = JSON.parse(await readFile(path.join(stage, 'metadata.json'), 'utf8')) as {
    animations: Record<string, { spritesheet: string; preparedSha256: string }>;
    sources: Record<string, { fileName: string; sha256: string }>;
  };
  for (const asset of [...Object.values(metadata.animations).map((item) =>
    ({ file: item.spritesheet, hash: item.preparedSha256 })), ...Object.values(metadata.sources).map((item) =>
    ({ file: item.fileName, hash: item.sha256 }))]) {
    if (!asset.file.startsWith('custom/') || manifest.files[asset.file.slice(7)] !== asset.hash) {
      throw new Error(`The staged manifest does not cover ${asset.file}.`);
    }
  }
  const archive = path.join(root, '.artifacts/billy-custom', `archive-${timestamp()}`);
  const pending = `${pack}.pending-${timestamp()}`;
  await mkdir(path.dirname(pack), { recursive: true });
  await cp(stage, pending, { recursive: true, errorOnExist: true, force: false });
  const hasPreviousPack = await exists(pack);
  try {
    if (hasPreviousPack) {
      await mkdir(path.dirname(archive), { recursive: true });
      await rename(pack, archive);
    }
    try { await rename(pending, pack); }
    catch (error) {
      if (hasPreviousPack) await rename(archive, pack);
      throw error;
    }
  } finally { await rm(pending, { recursive: true, force: true }); }
  console.log(`Published reviewed Billy pack: ${pack}`);
  if (hasPreviousPack) console.log(`Previous pack, artwork, and documentation archived: ${archive}`);
}

async function launch(): Promise<void> {
  const root = process.cwd();
  const [argument, option, value, ...extra] = process.argv.slice(2);
  if (argument === '--publish') {
    if (!option || value) throw new Error('Usage: prepare-billy-custom.ts --publish <staged-directory>');
    await publish(root, option);
    return;
  }
  if (!argument || (option && option !== '--output') || (option && !value) || extra.length) {
    throw new Error('Usage: prepare-billy-custom.ts <config.json> [--output <directory>]');
  }
  const configPath = path.resolve(argument);
  validateConfig(JSON.parse(await readFile(configPath, 'utf8')));
  const output = path.resolve(value ?? path.join(root, '.artifacts/billy-custom', `staged-${timestamp()}`));
  const assets = path.join(root, 'assets');
  if (output === assets || output.startsWith(`${assets}${path.sep}`)) throw new Error('Stage outside assets; --publish is required for runtime changes.');
  if (await exists(output)) throw new Error(`Staging directory already exists: ${output}`);
  const temporary = await mkdtemp(path.join(tmpdir(), 'billy-custom-'));
  try {
    const { build } = await import('esbuild');
    const entry = path.join(temporary, 'prepare.cjs');
    await build({ entryPoints: [path.join(root, 'scripts/prepare-billy-custom.ts')], outfile: entry,
      bundle: true, packages: 'external', platform: 'node', format: 'cjs' });
    const require = createRequire(path.join(root, 'package.json'));
    const electronPath: string = require('electron');
    const child = spawn(electronPath, [entry], { cwd: root, stdio: 'inherit',
      env: { ...process.env, BILLY_CUSTOM_OUTPUT: output, BILLY_CUSTOM_TEMP: temporary, BILLY_CUSTOM_CONFIG: configPath } });
    const code = await new Promise<number>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (exitCode) => resolve(exitCode ?? 1));
    });
    if (code !== 0) throw new Error(`Billy custom preparation failed with exit code ${code}.`);
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

void (process.versions.electron ? prepare() : launch()).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
