import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import {
  HIDE_PET_FOR_ONE_HOUR_CHANNEL,
  OPEN_SETTINGS_CHANNEL,
  SETTINGS_CHANGED_CHANNEL,
  SETTINGS_LOAD_CHANNEL,
  SETTINGS_SAVE_CHANNEL,
  SHOW_ABOUT_CHANNEL
} from '../../shared/ipcChannels.js';
import type { AppSettings } from '../../shared/settingsTypes.js';
import { applyAppSettings } from '../applySettings.js';
import { getAppSettings, setAppSettings } from '../store.js';

const HIDE_DURATION_MS = 60 * 60 * 1000;
let hideTimer: NodeJS.Timeout | undefined;

type SettingsIpcOptions = {
  openSettings: () => void;
  getPetWindow: () => BrowserWindow | undefined;
};

export function registerSettingsIpc(options: SettingsIpcOptions): void {
  ipcMain.handle(OPEN_SETTINGS_CHANNEL, (_event, ...args: unknown[]) => {
    if (args.length > 0) {
      throw new Error('settings:open does not accept arguments');
    }

    options.openSettings();
  });

  ipcMain.handle(SETTINGS_LOAD_CHANNEL, (_event, ...args: unknown[]) => {
    if (args.length > 0) {
      throw new Error('settings:load does not accept arguments');
    }

    return getAppSettings();
  });

  ipcMain.handle(SETTINGS_SAVE_CHANNEL, (_event, settings: unknown, ...args: unknown[]) => {
    if (args.length > 0 || !isAppSettings(settings)) {
      throw new Error('Invalid settings');
    }

    const savedSettings = setAppSettings(settings);
    applyAppSettings(savedSettings, options.getPetWindow());
    broadcastSettingsChanged(savedSettings);
    return savedSettings;
  });

  ipcMain.handle(SHOW_ABOUT_CHANNEL, (_event, ...args: unknown[]) => {
    if (args.length > 0) {
      throw new Error('app:show-about does not accept arguments');
    }

    showAboutDialog();
  });

  ipcMain.handle(HIDE_PET_FOR_ONE_HOUR_CHANNEL, (_event, ...args: unknown[]) => {
    if (args.length > 0) {
      throw new Error('pet-window:hide-one-hour does not accept arguments');
    }

    hidePetForOneHour(options.getPetWindow());
  });
}

export function showAboutDialog(): void {
  void dialog.showMessageBox({
    type: 'info',
    title: 'About Billu',
    message: 'Billu',
    detail: `Version ${app.getVersion()}\nA tiny desktop companion.`,
    buttons: ['OK']
  });
}

export function hidePetForOneHour(petWindow?: BrowserWindow): void {
  if (!petWindow || petWindow.isDestroyed()) {
    return;
  }

  petWindow.hide();

  if (hideTimer) {
    clearTimeout(hideTimer);
  }

  hideTimer = setTimeout(() => {
    hideTimer = undefined;

    if (!petWindow.isDestroyed()) {
      petWindow.showInactive();
    }
  }, HIDE_DURATION_MS);
}

function broadcastSettingsChanged(settings: AppSettings): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send(SETTINGS_CHANGED_CHANNEL, settings);
    }
  }
}

function isAppSettings(value: unknown): value is AppSettings {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const settings = value as Partial<AppSettings>;
  return (
    typeof settings.petSize === 'number' &&
    Number.isInteger(settings.petSize) &&
    settings.petSize >= 160 &&
    settings.petSize <= 320 &&
    typeof settings.animationSpeed === 'number' &&
    settings.animationSpeed >= 0.5 &&
    settings.animationSpeed <= 1.5 &&
    (settings.idleFrequency === 'off' ||
      settings.idleFrequency === 'low' ||
      settings.idleFrequency === 'normal' ||
      settings.idleFrequency === 'high') &&
    typeof settings.soundEnabled === 'boolean' &&
    typeof settings.alwaysOnTop === 'boolean' &&
    typeof settings.launchAtLogin === 'boolean' &&
    typeof settings.notificationsEnabled === 'boolean' &&
    (settings.theme === 'system' || settings.theme === 'light' || settings.theme === 'dark')
  );
}
