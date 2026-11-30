import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { BrowserWindow, MenuItemConstructorOptions, Rectangle } from 'electron';
import { loadMainModule } from './helpers/loadMainModule';
import { DEFAULT_APP_SETTINGS } from '../src/shared/settingsTypes';
import { getPetStageMetrics } from '../src/shared/petStage';

const workArea = { x: 0, y: 24, width: 1440, height: 850 };
const screen = {
  getPrimaryDisplay: () => ({ workArea }),
  getDisplayNearestPoint: () => ({ workArea }),
  getAllDisplays: () => [{ workArea }]
};

test('saving ordinary preferences never changes development login items or repeats unchanged packaged writes', async () => {
  const loginWrites: boolean[] = [];
  let enabled = false;
  const app = {
    isPackaged: false,
    getLoginItemSettings: () => ({ openAtLogin: enabled }),
    setLoginItemSettings: ({ openAtLogin }: { openAtLogin: boolean }) => { loginWrites.push(openAtLogin); enabled = openAtLogin; }
  };
  const module = await loadMainModule<typeof import('../src/main/applySettings')>('src/main/applySettings.ts', {
    app, BrowserWindow: {}, screen
  });
  module.applyAppSettings({ ...DEFAULT_APP_SETTINGS, launchAtLogin: true });
  assert.deepEqual(loginWrites, []);
  app.isPackaged = true;
  module.applyAppSettings(DEFAULT_APP_SETTINGS);
  assert.deepEqual(loginWrites, []);
  module.applyAppSettings({ ...DEFAULT_APP_SETTINGS, launchAtLogin: true });
  module.applyAppSettings({ ...DEFAULT_APP_SETTINGS, launchAtLogin: true, petId: 'billy' });
  module.applyAppSettings({ ...DEFAULT_APP_SETTINGS, launchAtLogin: true, theme: 'dark' });
  const supported = process.platform === 'darwin' || process.platform === 'win32';
  assert.deepEqual(loginWrites, supported ? [true] : []);
  module.applyAppSettings(DEFAULT_APP_SETTINGS);
  assert.deepEqual(loginWrites, supported ? [true, false] : []);
});

test('all pet sizes remain inside the nearest screen after drag, resize and off-screen restoration', async () => {
  const geometry = await loadMainModule<typeof import('../src/main/petWindowBounds')>('src/main/petWindowBounds.ts', { screen });
  for (const petSize of [160, 200, 256, 320]) {
    const metrics = getPetStageMetrics(petSize);
    for (const [x, y] of [[-9999, -9999], [9999, 9999], [200, 200]]) {
      const bounds = geometry.clampPetWindowBounds({ x, y, width: 1, height: 1 }, petSize);
      assert.equal(bounds.width, metrics.windowWidth);
      assert.equal(bounds.height, metrics.windowHeight);
      assert.ok(bounds.x + metrics.paddingX >= workArea.x);
      assert.ok(bounds.y + metrics.paddingTop >= workArea.y);
      assert.ok(bounds.x + metrics.paddingX + petSize <= workArea.x + workArea.width);
      assert.ok(bounds.y + metrics.paddingTop + petSize <= workArea.y + workArea.height);
      assert.equal(geometry.isVisibleOnAnyDisplay(bounds, petSize), true);
    }
    assert.equal(geometry.isVisibleOnAnyDisplay({ x: 9999, y: 9999, width: 20, height: 20 }, petSize), false);
  }
});

test('resizing from either cat preserves its center and reapplies window visibility preferences', async () => {
  const module = await loadMainModule<typeof import('../src/main/applySettings')>('src/main/applySettings.ts', {
    app: { isPackaged: false }, BrowserWindow: {}, screen
  });
  let bounds: Rectangle = { x: 300, y: 100, width: 332, height: 636 };
  const initialCenter = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const topPreferences: boolean[] = [];
  const workspacePreferences: boolean[] = [];
  const window = {
    getBounds: () => bounds, isDestroyed: () => false,
    setBounds: (next: Rectangle) => { bounds = next; },
    setAlwaysOnTop: (value: boolean) => topPreferences.push(value),
    setVisibleOnAllWorkspaces: (value: boolean) => workspacePreferences.push(value)
  } as unknown as BrowserWindow;
  for (const petId of ['billu', 'billy'] as const) {
    for (const petSize of [160, 320, 256]) {
      module.applyAppSettings({ ...DEFAULT_APP_SETTINGS, petId, petSize, alwaysOnTop: false }, window);
      assert.deepEqual({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }, initialCenter);
      assert.equal(bounds.width, getPetStageMetrics(petSize).windowWidth);
    }
  }
  assert.deepEqual(topPreferences, Array(6).fill(false));
  assert.deepEqual(workspacePreferences, Array(6).fill(false));
});

test('asset protocol rejects malformed encodings, unknown hosts and traversal without throwing', async () => {
  let handler!: (request: { url: string; headers?: Headers }) => Promise<Response>;
  const fetched: string[] = [];
  const module = await loadMainModule<typeof import('../src/main/protocols/spriteAssetProtocol')>(
    'src/main/protocols/spriteAssetProtocol.ts', {
      app: { isPackaged: false, getAppPath: () => process.cwd() },
      protocol: { handle: (_scheme: string, callback: typeof handler) => { handler = callback; } },
      net: { fetch: async (url: string) => { fetched.push(url); return new Response('asset'); } }
    }
  );
  module.registerSpriteAssetProtocol();
  for (const url of [
    'billu-asset://sprite-pack/%E0%A4%A', 'billu-asset://sprite-pack/%',
    'billu-asset://sprite-pack/%2e%2e%2fpackage.json', 'billu-asset://sprite-pack/frames%5cidle.png',
    'billu-asset://unknown-pack/frames/idle.png', 'https://sprite-pack/frames/idle.png',
    'billu-asset://user:password@sprite-pack/frames/idle.png', 'billu-asset://sprite-pack:80/frames/idle.png',
    'not a URL'
  ]) assert.equal((await handler({ url })).status, 400, url);
  assert.equal(fetched.length, 0);
  assert.equal((await handler({ url: 'billu-asset://sprite-pack/missing.png' })).status, 404);
  assert.equal((await handler({ url: 'billu-asset://sprite-pack/frames/idle/frame_000.png', headers: new Headers() })).status, 200);
  assert.equal(fetched.length, 1);
  assert.match(fetched[0], /assets\/billu_sprite_pack\/frames\/idle\/frame_000.png$/);
});

test('audio responses preserve byte lengths and partial-content headers while forwarding Range', async () => {
  let handler!: (request: { url: string; headers: Headers }) => Promise<Response>;
  const ranges: Array<string | null> = [];
  let partial = false;
  const module = await loadMainModule<typeof import('../src/main/protocols/spriteAssetProtocol')>(
    'src/main/protocols/spriteAssetProtocol.ts', {
      app: { isPackaged: false, getAppPath: () => process.cwd() },
      protocol: { handle: (_scheme: string, callback: typeof handler) => { handler = callback; } },
      net: { fetch: async (_url: string, options: { headers: Headers }) => {
        ranges.push(options.headers.get('Range'));
        return new Response(partial ? '234' : '012345', {
          status: partial ? 206 : 200, statusText: partial ? 'Partial Content' : 'OK',
          headers: { 'Content-Length': partial ? '3' : '6', 'Accept-Ranges': 'bytes',
            ...(partial ? { 'Content-Range': 'bytes 2-4/6' } : {}), 'Content-Type': 'application/octet-stream' }
        });
      } }
    }
  );
  module.registerSpriteAssetProtocol();
  const full = await handler({ url: 'billu-asset://sounds/timer.mp3', headers: new Headers() });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('Content-Length'), '6');
  assert.equal(full.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(full.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(full.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(await full.text(), '012345');
  partial = true;
  const response = await handler({ url: 'billu-asset://sounds/timer.mp3', headers: new Headers({ Range: 'bytes=2-4' }) });
  assert.equal(response.status, 206);
  assert.equal(response.statusText, 'Partial Content');
  assert.equal(response.headers.get('Content-Length'), '3');
  assert.equal(response.headers.get('Content-Range'), 'bytes 2-4/6');
  assert.equal(await response.text(), '234');
  assert.deepEqual(ranges, [null, 'bytes=2-4']);
});

test('native companion menu uses selected cat labels and dispatches every interaction correctly', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'billu-menu-'));
  try {
    const electron = {
      app: { getPath: () => directory, getVersion: () => '0.1.1' },
      ipcMain: { on: () => undefined }, BrowserWindow: {}, Menu: {}
    };
    const store = await loadMainModule<typeof import('../src/main/store')>('src/main/store.ts', electron);
    const menu = await loadMainModule<typeof import('../src/main/menu/petContextMenu')>('src/main/menu/petContextMenu.ts', electron);
    for (const petId of ['billu', 'billy'] as const) {
      store.setAppSettings({ ...DEFAULT_APP_SETTINGS, petId });
      const commands: string[] = [];
      let shown = 0;
      const template = menu.createCompanionMenuTemplate({ showPet: () => { shown++; }, sendPetCommand: (command) => commands.push(command) });
      const name = petId === 'billy' ? 'Billy' : 'Billu';
      assert.equal(template[0].label, `Show ${name}`);
      assert.equal(template[1].label, `Pet ${name}`);
      assert.equal(template.at(-1)?.label, `Wake ${name}`);
      template[0].click?.({} as never, {} as never, {} as never);
      assert.equal(shown, 1);
      const play = template.find((entry) => entry.label === 'Play')?.submenu as MenuItemConstructorOptions[];
      for (const action of play) action.click?.({} as never, {} as never, {} as never);
      assert.deepEqual(commands, ['wave', 'jump', 'spin', 'nuzzle', 'peek', 'scoot', 'boop', 'happy', 'dance', 'surprise', 'routine']);
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
