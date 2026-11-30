import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, openSync } from 'node:fs';
import { access, chmod, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import type { UpdateAsset } from '../../shared/updateTypes.js';

const run = promisify(execFile);
export const BUNDLE_IDENTIFIER = 'com.billu.desktop';

export type InstallTarget = { bundlePath: string } | { reason: string };

/** Finds the running .app and confirms it can be replaced in place. */
export async function resolveInstallTarget(executablePath: string): Promise<InstallTarget> {
  const bundlePath = path.resolve(executablePath, '../../..');
  if (!bundlePath.endsWith('.app')) return { reason: 'Billu is not running from an app bundle.' };
  if (bundlePath.startsWith('/Volumes/') || bundlePath.includes('/AppTranslocation/')) {
    return { reason: 'Move Billu to your Applications folder to get updates.' };
  }
  try {
    await access(path.dirname(bundlePath), constants.W_OK);
    await access(bundlePath, constants.W_OK);
  } catch {
    return { reason: 'Billu cannot replace itself in this folder. Move it to Applications to get updates.' };
  }
  return { bundlePath };
}

/** Streams a release zip to disk, checking its size and SHA-256 before it is trusted. */
export async function downloadAsset(
  url: string, asset: UpdateAsset, directory: string, fetcher: (url: string) => Promise<Response>
): Promise<string> {
  await mkdir(directory, { recursive: true });
  const destination = path.join(directory, asset.file);
  const response = await fetcher(url);
  if (!response.ok || !response.body) throw new Error(`Download failed (${response.status})`);
  const hash = createHash('sha256');
  let size = 0;
  const source = Readable.fromWeb(response.body as import('node:stream/web').ReadableStream<Uint8Array>);
  source.on('data', (chunk: Buffer) => {
    size += chunk.length;
    hash.update(chunk);
    if (size > asset.size) source.destroy(new Error('Download is larger than expected'));
  });
  try {
    await pipeline(source, createWriteStream(destination));
  } catch (error) {
    await rm(destination, { force: true });
    throw error;
  }
  if (size !== asset.size || hash.digest('hex') !== asset.sha256) {
    await rm(destination, { force: true });
    throw new Error('Downloaded update failed its integrity check');
  }
  return destination;
}

/** Unpacks the zip and checks the app's signature, identity and version. */
export async function prepareUpdate(zipPath: string, version: string, directory: string): Promise<string> {
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  await run('/usr/bin/ditto', ['-x', '-k', zipPath, directory]);
  const bundles = (await readdir(directory)).filter((name) => name.endsWith('.app'));
  if (bundles.length !== 1) throw new Error('Update does not contain exactly one app');
  const appPath = path.join(directory, bundles[0]);
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', appPath]);
  const plist = path.join(appPath, 'Contents/Info.plist');
  const read = async (key: string) => (await run('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', plist])).stdout.trim();
  if (await read('CFBundleIdentifier') !== BUNDLE_IDENTIFIER) throw new Error('Update is not Billu');
  if (await read('CFBundleShortVersionString') !== version) throw new Error('Update version does not match its release');
  return appPath;
}

/**
 * Waits for Billu to quit, then swaps bundles with renames so an interruption leaves
 * either the old or the new app in place, never neither.
 */
export const INSTALL_SCRIPT = `#!/bin/bash
set -u
pid="$1"; new="$2"; target="$3"; relaunch="$4"
for _ in $(seq 1 600); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
dir="$(dirname "$target")"
staged="$dir/.Billu-update-$$.app"; old="$dir/.Billu-previous-$$.app"
/usr/bin/ditto "$new" "$staged" || { rm -rf "$staged"; exit 1; }
/usr/bin/xattr -dr com.apple.quarantine "$staged" 2>/dev/null
mv "$target" "$old" || { rm -rf "$staged"; exit 1; }
if mv "$staged" "$target"; then rm -rf "$old"; else mv "$old" "$target"; rm -rf "$staged"; exit 1; fi
rm -rf "$(dirname "$new")"
if [ "$relaunch" = "1" ]; then /usr/bin/open "$target"; fi
`;

export async function launchInstaller(options: {
  pid: number; appPath: string; target: string; relaunch: boolean; directory: string;
}): Promise<void> {
  const script = path.join(options.directory, 'install-update.sh');
  await writeFile(script, INSTALL_SCRIPT, 'utf8');
  await chmod(script, 0o700);
  const log = path.join(options.directory, 'install-update.log');
  const output = openSync(log, 'a');
  const child = spawn('/bin/bash', [script, String(options.pid), options.appPath, options.target, options.relaunch ? '1' : '0'], {
    detached: true, stdio: ['ignore', output, output]
  });
  child.unref();
}
