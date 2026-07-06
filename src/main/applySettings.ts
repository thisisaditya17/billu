import { app, BrowserWindow } from 'electron';
import type { AppSettings } from '../shared/settingsTypes.js';
import { clampPetWindowBounds, getPetWindowSizeForPetSize } from './petWindowBounds.js';

export function applyAppSettings(settings: AppSettings, petWindow?: BrowserWindow): void {
  applyLaunchAtLogin(settings.launchAtLogin);

  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.setAlwaysOnTop(settings.alwaysOnTop, 'floating');
    petWindow.setVisibleOnAllWorkspaces(settings.alwaysOnTop, { visibleOnFullScreen: settings.alwaysOnTop });
    applyPetWindowSize(settings, petWindow);
  }
}

export function applyPetWindowSize(settings: AppSettings, petWindow: BrowserWindow): void {
  const bounds = petWindow.getBounds();
  const size = getPetWindowSize(settings);
  const nextX = Math.round(bounds.x + bounds.width - size.width);
  const nextY = Math.round(bounds.y + bounds.height - size.height);

  petWindow.setBounds(
    clampPetWindowBounds(
      {
        x: nextX,
        y: nextY,
        width: size.width,
        height: size.height
      },
      settings.petSize
    )
  );
}

export function getPetWindowSize(settings: AppSettings): { width: number; height: number } {
  return getPetWindowSizeForPetSize(settings.petSize);
}

function applyLaunchAtLogin(openAtLogin: boolean): void {
  try {
    app.setLoginItemSettings({
      openAtLogin,
      openAsHidden: false
    });
  } catch {
    // Some development or unsigned environments do not support login item writes.
  }
}
