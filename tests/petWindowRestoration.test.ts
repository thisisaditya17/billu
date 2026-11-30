import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Rectangle } from 'electron';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';
import { getPetStageMetrics } from '../src/shared/petStage';
import { loadMainModule } from './helpers/loadMainModule';

test('startup restores the saved cat center when new overlay padding changes window dimensions', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-window-restore-'));
  try {
    let captured!: Rectangle;
    const capturedBounds = new Error('Native window construction intercepted');
    class BrowserWindow { constructor(options: Rectangle) { captured = options; throw capturedBounds; } }
    const workArea = { x: 0, y: 0, width: 1440, height: 900 };
    const module = await loadMainModule<typeof import('../src/main/windows/petWindow')>('src/main/windows/petWindow.ts', {
      app: { getPath: () => directory, getVersion: () => '0.1.1', getAppPath: () => process.cwd() }, ipcMain: { on: () => undefined },
      BrowserWindow, Menu: {}, powerMonitor: {}, systemPreferences: {},
      screen: { getPrimaryDisplay: () => ({ workArea }), getAllDisplays: () => [{ workArea }], getDisplayNearestPoint: () => ({ workArea }) }
    });
    for (const [petSize, width, height] of [[160, 288, 540], [256, 332, 636], [320, 416, 700]]) {
      const saved = { x: 300, y: 100, width, height };
      writeFileSync(path.join(directory, 'billu-preferences.json'), JSON.stringify({
        appSettings: { ...DEFAULT_APP_SETTINGS, petSize }, petWindowBounds: saved
      }));
      assert.throws(() => module.createPetWindow({} as never), (error) => error === capturedBounds);
      const metrics = getPetStageMetrics(petSize);
      assert.equal(captured.width, metrics.windowWidth);
      assert.equal(captured.height, metrics.windowHeight);
      assert.equal(captured.x + metrics.paddingX + petSize / 2, saved.x + saved.width / 2);
      assert.equal(captured.y + metrics.paddingTop + petSize / 2, saved.y + saved.height / 2);
    }
    // A cat that was partly outside the screen is moved only as far as needed.
    writeFileSync(path.join(directory, 'billu-preferences.json'), JSON.stringify({
      appSettings: { ...DEFAULT_APP_SETTINGS, petSize: 160 },
      petWindowBounds: { x: -100, y: -210, width: 288, height: 540 }
    }));
    assert.throws(() => module.createPetWindow({} as never), (error) => error === capturedBounds);
    const metrics = getPetStageMetrics(160);
    assert.equal(captured.x + metrics.paddingX, workArea.x);
    assert.equal(captured.y + metrics.paddingTop, workArea.y);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
