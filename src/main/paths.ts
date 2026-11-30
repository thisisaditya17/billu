import { app } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PetId } from '../shared/petTypes.js';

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

export function getSpritePackPath(petId: PetId = 'billu'): string {
  const directory = petId === 'billy' ? 'billy_sprite_pack' : 'billu_sprite_pack';
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'assets', directory);
  }

  return path.join(app.getAppPath(), 'assets', directory);
}

export function getSoundsPath(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'assets/sounds');
  }

  return path.join(app.getAppPath(), 'assets/sounds');
}
