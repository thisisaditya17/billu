import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { extractFile, listPackage } from '@electron/asar';
import { getContentSecurityPolicy } from '../src/shared/contentSecurityPolicy';

// Read-only package inspection. Does not launch, install, sign, or change preferences.
const root = process.cwd();
const bundle = path.resolve(process.argv[2] ?? '.artifacts/qa-packaged/mac-arm64/Billu.app');
const resources = path.join(bundle, 'Contents/Resources');
const archive = path.join(resources, 'app.asar');
const entries = new Set(listPackage(archive).map((name) => name.replace(/^\//, '')));
const checks: string[] = [];
const passed = (message: string) => { checks.push(message); console.log(`PASS ${message}`); };
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.DS_Store') return [];
    const filename = path.join(directory, entry.name);
    return entry.isDirectory() ? files(filename) : [filename];
  });
}

for (const required of ['dist/main/index.js', 'dist/preload/index.cjs', 'dist/shared/settingsTypes.js', 'dist/renderer/index.html']) {
  assert.ok(entries.has(required), `Missing entry ${required}`);
}
const packageJson = JSON.parse(extractFile(archive, 'package.json').toString()) as {
  main: string; version: string; dependencies: Record<string, string>;
};
assert.equal(packageJson.main, 'dist/main/index.js');
passed('main, sandbox preload, renderer and shared entry points exist in ASAR');

// electron-builder intentionally omits TypeScript declaration files from apps.
const distribution = files(path.join(root, 'dist')).filter((filename) =>
  !filename.endsWith('.tsbuildinfo') && !/\.d\.(?:ts|cts|mts)$/.test(filename));
for (const filename of distribution) {
  const relative = path.relative(root, filename);
  assert.ok(entries.has(relative), `Missing build output ${relative}`);
  assert.equal(hash(extractFile(archive, relative)), hash(readFileSync(filename)), `Stale build output ${relative}`);
}
passed(`${distribution.length} compiled files match workspace SHA-256 hashes`);

let relativeImports = 0;
for (const filename of distribution.filter((filename) => /\.(?:js|cjs)$/.test(filename) && !filename.includes('/renderer/'))) {
  const source = readFileSync(filename, 'utf8');
  for (const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(|\brequire\s*\()\s*['"]([^'"]+)['"]/g)) {
    if (!match[1].startsWith('.')) continue;
    const referenced = path.normalize(path.join(path.dirname(path.relative(root, filename)), match[1]));
    assert.ok(entries.has(referenced), `Unresolved packaged import ${referenced}`);
    relativeImports++;
  }
}
passed(`${relativeImports} relative main/preload/shared imports resolve inside ASAR`);

for (const dependency of Object.keys(packageJson.dependencies)) {
  assert.ok(entries.has(`node_modules/${dependency}/package.json`), `Missing runtime dependency ${dependency}`);
}
passed('all declared production dependencies are present');

const html = extractFile(archive, 'dist/renderer/index.html').toString();
let rendererReferences = 0;
for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  assert.ok(match[1].startsWith('./'), `Renderer reference must work under file://: ${match[1]}`);
  assert.ok(entries.has(path.posix.join('dist/renderer', match[1])), `Missing renderer resource ${match[1]}`);
  rendererReferences++;
}
assert.ok(rendererReferences >= 2);
passed('renderer script and stylesheet references resolve under file://');

const assetCounts: Record<string, number> = {};
let assetBytes = 0;
for (const directory of ['billu_sprite_pack', 'billy_sprite_pack', 'sounds']) {
  const sourceFiles = files(path.join(root, 'assets', directory));
  for (const filename of sourceFiles) {
    const relative = path.relative(root, filename);
    const source = readFileSync(filename);
    assert.equal(hash(readFileSync(path.join(resources, relative))), hash(source), `Asset mismatch ${relative}`);
    assetBytes += source.byteLength;
  }
  assetCounts[directory] = sourceFiles.length;
  passed(`${sourceFiles.length} ${directory} files, including source/custom atlases, match workspace SHA-256 hashes`);
}

const metadata = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', path.join(bundle, 'Contents/Info.plist')], { encoding: 'utf8' })) as {
  CFBundleIdentifier: string; CFBundleExecutable: string; CFBundleIconFile: string; CFBundleShortVersionString: string;
};
assert.equal(metadata.CFBundleIdentifier, 'com.billu.desktop');
assert.equal(metadata.CFBundleShortVersionString, packageJson.version);
assert.equal(hash(readFileSync(path.join(resources, metadata.CFBundleIconFile))), hash(readFileSync(path.join(root, 'build/icon.icns'))));
passed('bundle identifier, app version and exact ICNS icon match configuration');

const executable = path.join(bundle, 'Contents/MacOS', metadata.CFBundleExecutable);
const architecture = execFileSync('/usr/bin/lipo', ['-archs', executable], { encoding: 'utf8' }).trim();
assert.equal(architecture, process.arch);
const osVersion = execFileSync('/usr/bin/sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim();
passed(`native executable architecture matches host ${process.arch}`);

const cspMatch = html.match(/<meta[^>]+http-equiv="Content-Security-Policy"[^>]+content="([^"]+)"/i);
// Vite encodes attribute quotes; browsers decode these before enforcing CSP.
const csp = cspMatch?.[1].replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&');
assert.equal(csp, getContentSecurityPolicy(false), 'Packaged HTML must use the production CSP');
passed('packaged HTML enforces production CSP without inline or eval script permission');
const result = {
  bundle, host: { platform: process.platform, architecture: process.arch, osVersion, node: process.version },
  architecture, appVersion: packageJson.version, assetCounts, assetBytes,
  compiledFiles: distribution.length, relativeImports, rendererReferences,
  csp: csp ?? null, checks,
  limits: ['Directory bundle only; no DMG installation.', 'No code signing or notarization performed.',
    'No app process launched by this validator.', 'Current host architecture only; Intel execution unverified.']
};
const report = path.join(path.dirname(path.dirname(bundle)), 'static-validation.json');
writeFileSync(report, JSON.stringify(result, null, 2));
console.log(`Static package report: ${report}`);
