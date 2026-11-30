/**
 * End-to-end check of self-updating on this Mac, without publishing anything:
 * packages the current app and a newer copy, serves the newer one from 127.0.0.1,
 * launches the older one from a temporary Applications folder with its own profile,
 * and confirms it downloads, verifies and swaps itself to the newer version.
 * Run after `npm run build`: node --import tsx scripts/update-qa.ts
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Arch, build, Platform, type Configuration } from 'electron-builder';
import { load } from 'js-yaml';
import { compareVersions, UPDATE_MANIFEST_NAME, type UpdateManifest } from '../src/shared/updateTypes';

const root = process.cwd();
const work = mkdtempSync(path.join(tmpdir(), 'billu-update-qa-'));
const config = load(readFileSync(path.join(root, 'electron-builder.yml'), 'utf8')) as Configuration;
const current = (JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string }).version;
const [major, minor, patch] = current.split('.').map(Number);
const next = `${major}.${minor}.${patch + 1}`;
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const plistVersion = (app: string) => execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(app, 'Contents/Info.plist')]).toString().trim();

async function packageApp(version: string, output: string): Promise<string> {
  await build({
    targets: Platform.MAC.createTarget('dir', arch === 'arm64' ? Arch.arm64 : Arch.x64),
    config: { ...config, directories: { ...config.directories, output }, extraMetadata: { version } }
  });
  const app = path.join(output, arch === 'arm64' ? 'mac-arm64' : 'mac', 'Billu.app');
  assert.equal(plistVersion(app), version);
  return app;
}

console.log(`Packaging Billu ${current} (installed) and ${next} (update) for ${arch}…`);
const oldApp = await packageApp(current, path.join(work, 'build-old'));
const newApp = await packageApp(next, path.join(work, 'build-new'));
const feed = path.join(work, 'feed');
mkdirSync(feed);
const file = `Billu-${next}-${arch}-mac.zip`;
execFileSync('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', newApp, path.join(feed, file)]);
const zip = readFileSync(path.join(feed, file));
const manifest: UpdateManifest = { version: next, headline: 'Update QA', notes: '', assets: { [arch]: { file, sha256: createHash('sha256').update(zip).digest('hex'), size: statSync(path.join(feed, file)).size } } };
writeFileSync(path.join(feed, UPDATE_MANIFEST_NAME), JSON.stringify(manifest));

const requests: string[] = [];
const server = createServer((request, response) => {
  const name = path.basename(new URL(request.url ?? '/', 'http://localhost').pathname);
  requests.push(name);
  const filePath = path.join(feed, name);
  if (!existsSync(filePath)) { response.writeHead(404).end(); return; }
  response.end(readFileSync(filePath));
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = (server.address() as { port: number }).port;

const applications = path.join(work, 'Applications');
mkdirSync(applications);
const installed = path.join(applications, 'Billu.app');
execFileSync('/usr/bin/ditto', [oldApp, installed]);
const profile = path.join(work, 'profile');
console.log(`Launching ${current} from ${installed}…`);
const child = spawn(path.join(installed, 'Contents/MacOS/Billu'), [`--user-data-dir=${profile}`], {
  stdio: 'inherit',
  env: { ...process.env, BILLU_UPDATE_FEED: `http://127.0.0.1:${port}/${UPDATE_MANIFEST_NAME}`, BILLU_UPDATE_QUIT_WHEN_READY: '1' }
});
const exitCode = await Promise.race([
  new Promise<number>((resolve) => child.once('exit', (code) => resolve(code ?? 0))),
  pause(120_000).then(() => { child.kill(); throw new Error('Billu did not finish downloading the update in time'); })
]);
assert.equal(exitCode, 0);
assert.deepEqual(requests, [UPDATE_MANIFEST_NAME, file]);
assert.ok(existsSync(path.join(profile, 'billu-preferences.json')), 'QA used its own profile, not the real one');

for (let waited = 0; plistVersion(installed) !== next; waited += 250) {
  if (waited > 60_000) throw new Error('The installer did not swap the app in time');
  await pause(250);
}
await pause(500);
execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', installed]);
assert.deepEqual(readdirSync(applications), ['Billu.app'], 'no staged or previous copies remain');
assert.equal(existsSync(path.join(profile, 'updates/extracted')), false, 'the extracted update was cleaned up');
assert.ok(compareVersions(plistVersion(installed), current) > 0);
server.close();
console.log(`PASS ${current} downloaded ${next} from the feed, verified it, and replaced itself on quit (${installed}).`);
