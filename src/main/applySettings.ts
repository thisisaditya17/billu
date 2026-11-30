import { app, BrowserWindow } from 'electron';
import type { AppSettings } from '../shared/settingsTypes.js';
import { clampPetWindowBounds, getPetWindowSizeForPetSize, resizePetWindowBounds } from './petWindowBounds.js';

export function applyAppSettings(settings: AppSettings, petWindow?: BrowserWindow): void {
  applyLaunchAtLogin(settings.launchAtLogin);

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.setAlwaysOnTop(settings.alwaysOnTop, 'floating');
    petWindow.setVisibleOnAllWorkspaces(settings.alwaysOnTop, { visibleOnFullScreen: settings.alwaysOnTop });
    applyPetWindowSize(settings, petWindow);
  }
}

export function applyPetWindowSize(settings: AppSettings, petWindow: BrowserWindow): void {
  petWindow.setBounds(
    clampPetWindowBounds(resizePetWindowBounds(petWindow.getBounds(), settings.petSize), settings.petSize)
  );
}

export function getPetWindowSize(settings: AppSettings): { width: number; height: number } {
  return getPetWindowSizeForPetSize(settings.petSize);
}

function applyLaunchAtLogin(openAtLogin: boolean): void {
  // Development runs use Electron's shared executable, never the installed app.
  // Registering it would change the user's login items whenever a control saves.
  if (!app.isPackaged || !['darwin', 'win32'].includes(process.platform)) return;
  try {
    if (app.getLoginItemSettings().openAtLogin === openAtLogin) return;
    app.setLoginItemSettings({
      openAtLogin,
      openAsHidden: false
    });
  } catch {
    // Some development or unsigned environments do not support login item writes.
  }
}
