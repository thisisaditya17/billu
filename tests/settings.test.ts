import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes.ts';
import { isAppSettings, migrateAppSettings } from '../src/shared/settingsValidation.ts';
import { isCompanionState } from '../src/shared/companionTypes.ts';

test('migration retains each valid legacy preference and adds calm defaults', () => {
  const migrated = migrateAppSettings({
    petSize: 192, animationSpeed: 0.75, idleFrequency: 'off', soundEnabled: true,
    alwaysOnTop: false, launchAtLogin: true, notificationsEnabled: false, theme: 'dark'
  });
  assert.equal(migrated.petSize, 192);
  assert.equal(migrated.animationSpeed, 0.75);
  assert.equal(migrated.idleFrequency, 'off');
  assert.equal(migrated.soundEnabled, true);
  assert.equal(migrated.alwaysOnTop, false);
  assert.equal(migrated.launchAtLogin, true);
  assert.equal(migrated.notificationsEnabled, false);
  assert.equal(migrated.theme, 'dark');
  assert.equal(migrated.hoverBehavior, 'brief');
  assert.equal(migrated.petId, 'billu');
  assert.equal(migrated.pettingEnabled, false);
  assert.equal(isAppSettings(migrated), true);
});

test('one corrupt preference cannot reset other saved choices', () => {
  const migrated = migrateAppSettings({ ...DEFAULT_APP_SETTINGS, petSize: NaN, theme: 'dark', bedtimeStart: '25:80' });
  assert.equal(migrated.petSize, DEFAULT_APP_SETTINGS.petSize);
  assert.equal(migrated.theme, 'dark');
  assert.equal(migrated.bedtimeStart, '22:00');
  assert.deepEqual(migrateAppSettings(migrated), migrated);
});

test('IPC validation rejects malformed or expanded settings payloads', () => {
  assert.equal(isAppSettings(DEFAULT_APP_SETTINGS), true);
  for (const patch of [
    { petId: 'unknown-cat' }, { petSize: 200.1 }, { animationSpeed: Infinity }, { hoverBehavior: 'sometimes' },
    { reducedMotion: 'true' }, { greetingName: 'a'.repeat(41) }, { greetingName: 'hello\nworld' },
    { favoriteTrick: 'fly' }, { bedtimeEnd: '7:00' }, { unexpected: true }
  ]) assert.equal(isAppSettings({ ...DEFAULT_APP_SETTINGS, ...patch }), false);
  assert.equal(isAppSettings({ petSize: 256 }), false);
});

test('cat preference survives migration and unknown cats recover to Billu', () => {
  const billy = { ...DEFAULT_APP_SETTINGS, petId: 'billy' as const, favoriteTrick: 'jump' as const };
  assert.equal(isAppSettings(billy), true);
  assert.deepEqual(migrateAppSettings(billy), billy);
  const recovered = migrateAppSettings({ ...billy, petId: '../unknown-cat' });
  assert.equal(recovered.petId, 'billu');
  assert.equal(recovered.favoriteTrick, 'jump');
});

test('empty or malformed old state receives independent safe defaults', () => {
  for (const value of [undefined, null, false, [], 'settings']) {
    assert.deepEqual(migrateAppSettings(value), DEFAULT_APP_SETTINGS);
  }
});

test('companion state validates local calendar dates and finite wake overrides', () => {
  assert.equal(isCompanionState({ manualNap: false }), true);
  assert.equal(isCompanionState({ manualNap: true, lastGreetingDate: '2024-02-29', awakeUntil: 123456 }), true);
  for (const state of [
    { manualNap: 'yes' }, { manualNap: false, lastGreetingDate: '2025-02-29' },
    { manualNap: false, lastGreetingDate: '2026-09-10T00:00:00Z' },
    { manualNap: false, awakeUntil: Infinity }, { manualNap: false, awakeUntil: -1 },
    { manualNap: false, secret: 'unknown' }
  ]) assert.equal(isCompanionState(state), false);
});
