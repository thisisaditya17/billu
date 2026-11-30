import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadMainModule } from './helpers/loadMainModule';
import {
  compareVersions, isUpdateManifest, isUpdateReadyNotice, updateReadyMessage, type UpdateManifest
} from '../src/shared/updateTypes';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';
import { migrateAppSettings } from '../src/shared/settingsValidation';
import { downloadAsset, INSTALL_SCRIPT, resolveInstallTarget } from '../src/main/updates/updateInstaller';

const temporary = () => mkdtempSync(path.join(tmpdir(), 'billu-update-test-'));
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const manifest = (patch: Partial<UpdateManifest> = {}): UpdateManifest => ({
  version: '0.1.2', headline: 'Special days', notes: 'Celebrate together.',
  assets: { arm64: { file: 'Billu-0.1.2-arm64-mac.zip', sha256: 'a'.repeat(64), size: 10 } }, ...patch
});

test('versions compare numerically, not as text', () => {
  assert.ok(compareVersions('0.1.10', '0.1.9') > 0);
  assert.ok(compareVersions('1.0.0', '0.9.9') > 0);
  assert.equal(compareVersions('0.1.1', '0.1.1'), 0);
  assert.ok(compareVersions('0.1.1', '0.2.0') < 0);
});

test('update manifests are strictly validated', () => {
  assert.equal(isUpdateManifest(manifest()), true);
  for (const patch of [
    { version: 'v0.1.2' }, { version: '0.1' }, { headline: 'x'.repeat(81) }, { headline: 'two\nlines' },
    { assets: {} }, { assets: { ia32: manifest().assets.arm64 } },
    { assets: { arm64: { file: '../evil.zip', sha256: 'a'.repeat(64), size: 10 } } },
    { assets: { arm64: { file: 'Billu.dmg', sha256: 'a'.repeat(64), size: 10 } } },
    { assets: { arm64: { file: 'Billu.zip', sha256: 'XYZ', size: 10 } } },
    { assets: { arm64: { file: 'Billu.zip', sha256: 'a'.repeat(64), size: 0 } } }
  ]) assert.equal(isUpdateManifest({ ...manifest(), ...patch }), false, JSON.stringify(patch));
  assert.equal(isUpdateReadyNotice({ version: '0.1.2', headline: '' }), true);
  assert.equal(isUpdateReadyNotice({ version: 'soon', headline: '' }), false);
  assert.equal(updateReadyMessage({ version: '0.1.2', headline: 'Special days' }), 'I learned something new: Special days! Right-click me to update ✨');
  assert.match(updateReadyMessage({ version: '0.1.2', headline: '' }), /0\.1\.2/);
});

test('automatic updates default on and survive migration of older settings', () => {
  assert.equal(DEFAULT_APP_SETTINGS.autoUpdate, true);
  const legacy: Partial<typeof DEFAULT_APP_SETTINGS> = { ...DEFAULT_APP_SETTINGS, theme: 'dark' };
  delete legacy.autoUpdate;
  assert.equal(migrateAppSettings(legacy).autoUpdate, true);
  assert.equal(migrateAppSettings({ ...DEFAULT_APP_SETTINGS, autoUpdate: false }).autoUpdate, false);
});

test('downloads are kept only when size and SHA-256 match', async () => {
  const directory = temporary();
  try {
    const bytes = new TextEncoder().encode('billu zip!');
    const asset = { file: 'Billu-0.1.2-arm64-mac.zip', sha256: sha(bytes), size: bytes.length };
    const fetcher = async () => new Response(bytes);
    const saved = await downloadAsset('http://feed/x.zip', asset, directory, fetcher);
    assert.deepEqual(readFileSync(saved), Buffer.from(bytes));
    await assert.rejects(downloadAsset('http://feed/x.zip', { ...asset, sha256: 'b'.repeat(64) }, directory, fetcher), /integrity/);
    await assert.rejects(downloadAsset('http://feed/x.zip', { ...asset, size: 4 }, directory, fetcher));
    await assert.rejects(downloadAsset('http://feed/x.zip', asset, directory, async () => new Response('', { status: 404 })), /404/);
    assert.deepEqual(readdirSync(directory), [], 'rejected downloads are removed');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('updates install only where Billu can replace itself', async () => {
  const directory = temporary();
  try {
    const app = path.join(directory, 'Applications/Billu.app');
    mkdirSync(path.join(app, 'Contents/MacOS'), { recursive: true });
    assert.deepEqual(await resolveInstallTarget(path.join(app, 'Contents/MacOS/Billu')), { bundlePath: app });
    assert.match((await resolveInstallTarget('/Volumes/Billu 0.1.1/Billu.app/Contents/MacOS/Billu') as { reason: string }).reason, /Applications/);
    assert.match((await resolveInstallTarget('/private/var/folders/x/AppTranslocation/y/d/Billu.app/Contents/MacOS/Billu') as { reason: string }).reason, /Applications/);
    assert.ok('reason' in await resolveInstallTarget('/usr/local/bin/electron'));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('install script swaps the bundle after Billu exits and cleans up', () => {
  const directory = temporary();
  try {
    const target = path.join(directory, 'Applications/Billu.app');
    const fresh = path.join(directory, 'updates/extracted/Billu.app');
    mkdirSync(target, { recursive: true });
    mkdirSync(fresh, { recursive: true });
    writeFileSync(path.join(target, 'version'), 'old');
    writeFileSync(path.join(fresh, 'version'), 'new');
    const script = path.join(directory, 'install.sh');
    writeFileSync(script, INSTALL_SCRIPT);
    // A PID that has already exited stands in for the quitting app.
    const exited = Number(execFileSync('/bin/bash', ['-c', 'true & echo $!']).toString().trim());
    execFileSync('/bin/bash', [script, String(exited), fresh, target, '0']);
    assert.equal(readFileSync(path.join(target, 'version'), 'utf8'), 'new');
    assert.deepEqual(readdirSync(path.join(directory, 'Applications')), ['Billu.app'], 'no staged or previous copies remain');
    assert.equal(existsSync(path.dirname(fresh)), false);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('menus offer a restart only once an update is ready, and always a manual check', async () => {
  const directory = temporary();
  try {
    const electron = { app: { getPath: () => directory, getVersion: () => '0.1.1', quit: () => undefined }, ipcMain: { on: () => undefined }, BrowserWindow: {}, Menu: {} };
    const menu = await loadMainModule<typeof import('../src/main/menu/petContextMenu')>('src/main/menu/petContextMenu.ts', electron);
    let state: 'idle' | 'ready' = 'idle';
    const calls: string[] = [];
    const updates = {
      getStatus: () => ({ state, currentVersion: '0.1.1', version: '0.1.2' }),
      restart: () => calls.push('restart'), check: () => calls.push('check')
    };
    assert.deepEqual(menu.createUpdateMenuTemplate(updates), []);
    assert.deepEqual(menu.createUpdateMenuTemplate(undefined), []);
    state = 'ready';
    const [item] = menu.createUpdateMenuTemplate(updates);
    assert.equal(item.label, 'Restart to Update Billu');
    assert.equal(item.sublabel, 'Version 0.1.2');
    item.click?.({} as never, {} as never, {} as never);
    const options = {
      showPet: () => undefined, sendPetCommand: () => undefined, openSettings: () => undefined, openReminders: () => undefined,
      hidePetForOneHour: () => undefined, showAbout: () => undefined, sendTimerCommand: () => undefined,
      getTimerStatus: () => ({ canStartFocus: true, canPause: false, canResume: false, canStop: false }), updates
    };
    const labels = (template: { label?: string }[]) => template.map((entry) => entry.label);
    assert.equal(labels(menu.createPetMenuTemplate(options as never))[0], 'Restart to Update Billu');
    assert.ok(!labels(menu.createPetMenuTemplate(options as never)).includes('Check for Updates…'), 'a ready update replaces the check');
    state = 'idle';
    const check = menu.createPetMenuTemplate(options as never).find((entry) => entry.label === 'Check for Updates…');
    check?.click?.({} as never, {} as never, {} as never);
    assert.deepEqual(calls, ['restart', 'check']);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
