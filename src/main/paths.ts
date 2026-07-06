import { app } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL ?? 'http://127.0.0.1:5173';

export function getPreloadPath(): string {
  return path.join(app.getAppPath(), 'dist/preload/index.cjs');
}

export function getRendererUrl(route = ''): string {
  if (!app.isPackaged) {
    return `${DEV_SERVER_URL}/${route}`;
  }

  const htmlPath = path.join(app.getAppPath(), 'dist/renderer/index.html');
  return `${pathToFileURL(htmlPath).toString()}${route}`;
}

export function getSpritePackPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'assets/billu_sprite_pack');
  }

  return path.join(app.getAppPath(), 'assets/billu_sprite_pack');
}

export function getSoundsPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'assets/sounds');
  }

  return path.join(app.getAppPath(), 'assets/sounds');
}
