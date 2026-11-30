import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createPreferenceDeserializer } from '../src/main/preferenceRecovery';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';
import { APP_SETTINGS_VERSION } from '../src/shared/settingsValidation';
import { loadMainModule } from './helpers/loadMainModule';

test('corrupt JSON is backed up exactly once before isolated real storage recovers', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-corrupt-'));
  try {
    const filename = path.join(directory, 'billu-preferences.json');
    const original = '{ "appSettings": { "petId": "billy",';
    writeFileSync(filename, original);
    const store = await loadMainModule<typeof import('../src/main/store')>('src/main/store.ts', {
      app: { getPath: () => directory, getVersion: () => '0.1.1' }, ipcMain: { on: () => undefined }
    });
    assert.deepEqual(store.getAppSettings(), DEFAULT_APP_SETTINGS);
    const backups = readdirSync(directory).filter((name) => name.includes('.corrupt-'));
    assert.equal(backups.length, 1);
    assert.equal(readFileSync(path.join(directory, backups[0]), 'utf8'), original);
    store.setAppSettings({ ...DEFAULT_APP_SETTINGS, petId: 'billy' });
    const recovered = JSON.parse(readFileSync(filename, 'utf8'));
    assert.equal(recovered.appSettings.petId, 'billy');
    assert.equal(recovered.appSettingsVersion, APP_SETTINGS_VERSION);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('recovery refuses to discard damaged settings if the recovery copy cannot be saved', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-recovery-'));
  try {
    const deserialize = createPreferenceDeserializer(path.join(directory, 'missing'));
    assert.throws(() => deserialize('broken JSON'), /ENOENT/);
    assert.deepEqual(deserialize('{"petId":"billy"}'), { petId: 'billy' });
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('legacy settings migrate independently while corrupt companion and position state recover', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-migration-'));
  try {
    const filename = path.join(directory, 'billu-preferences.json');
    writeFileSync(filename, JSON.stringify({
      appSettingsVersion: 1, appSettings: { theme: 'dark', soundEnabled: true, petSize: -50 },
      companion: { manualNap: 'yes' }, petWindowBounds: { x: 'invalid', y: 0, width: 0, height: 0 }
    }));
    const store = await loadMainModule<typeof import('../src/main/store')>('src/main/store.ts', {
      app: { getPath: () => directory, getVersion: () => '0.1.1' }, ipcMain: { on: () => undefined }
    });
    assert.deepEqual(store.getAppSettings(), { ...DEFAULT_APP_SETTINGS, theme: 'dark', soundEnabled: true });
    assert.deepEqual(store.getCompanionState(), { manualNap: false });
    assert.equal(store.getPetWindowBounds(), undefined);
    assert.equal(JSON.parse(readFileSync(filename, 'utf8')).appSettingsVersion, APP_SETTINGS_VERSION);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
