import type { WebPreferences } from 'electron';
import { getPreloadPath } from '../paths.js';

export function createSecureWebPreferences(): WebPreferences {
  return {
    preload: getPreloadPath(),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true
  };
}
