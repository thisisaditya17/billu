import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import {
  HIDE_PET_FOR_ONE_HOUR_CHANNEL,
  OPEN_SETTINGS_CHANNEL,
  SETTINGS_CHANGED_CHANNEL,
  SETTINGS_LOAD_CHANNEL,
  SETTINGS_SAVE_CHANNEL,
  SHOW_ABOUT_CHANNEL,
  SHOW_PET_CHANNEL
} from '../../shared/ipcChannels.js';
import type { AppSettings } from '../../shared/settingsTypes.js';
import { isAppSettings } from '../../shared/settingsValidation.js';
import { applyAppSettings } from '../applySettings.js';
import { getAppSettings, setAppSettings } from '../store.js';
import { notifyPetWindowLifecycle } from '../windows/petWindowEvents.js';
import { refreshDesktopMenu } from '../menu/desktopMenu.js';

const HIDE_DURATION_MS = 60 * 60 * 1000;
let hideTimer: NodeJS.Timeout | undefined;

type SettingsIpcOptions = {
  openSettings: () => void;
  getPetWindow: () => BrowserWindow | undefined;
  showPet: () => void;
};

export function registerSettingsIpc(options: SettingsIpcOptions): void {
  ipcMain.handle(SHOW_PET_CHANNEL, (event, ...args: unknown[]) => {
    validateSender(event.sender);
    if (args.length > 0) throw new Error('pet-window:show does not accept arguments');
    options.showPet();
  });

  ipcMain.handle(OPEN_SETTINGS_CHANNEL, (event, ...args: unknown[]) => {
    validateSender(event.sender);
    if (args.length > 0) {
      throw new Error('settings:open does not accept arguments');
    }

    options.openSettings();
  });

  ipcMain.handle(SETTINGS_LOAD_CHANNEL, (event, ...args: unknown[]) => {
    validateSender(event.sender);
    if (args.length > 0) {
      throw new Error('settings:load does not accept arguments');
    }

    return getAppSettings();
  });

  ipcMain.handle(SETTINGS_SAVE_CHANNEL, (event, settings: unknown, ...args: unknown[]) => {
    validateSender(event.sender);
    if (args.length > 0 || !isAppSettings(settings)) {
      throw new Error('Invalid settings');
    }

    const previousPetId = getAppSettings().petId;
    const savedSettings = setAppSettings(settings);
    applyAppSettings(savedSettings, options.getPetWindow());
    broadcastSettingsChanged(savedSettings);
    if (savedSettings.petId !== previousPetId) refreshDesktopMenu();
    return savedSettings;
  });

  ipcMain.handle(SHOW_ABOUT_CHANNEL, (event, ...args: unknown[]) => {
    validateSender(event.sender);
    if (args.length > 0) {
      throw new Error('app:show-about does not accept arguments');
    }

    showAboutDialog();
  });

  ipcMain.handle(HIDE_PET_FOR_ONE_HOUR_CHANNEL, (event, ...args: unknown[]) => {
    validateSender(event.sender);
    if (args.length > 0) {
      throw new Error('pet-window:hide-one-hour does not accept arguments');
    }

    hidePetForOneHour(options.getPetWindow());
  });
}

function validateSender(sender: Electron.WebContents): void {
  const window = BrowserWindow.fromWebContents(sender);
  if (!window || window.isDestroyed()) throw new Error('Settings IPC denied');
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
  notifyPetWindowLifecycle(petWindow);

  if (hideTimer) {
    clearTimeout(hideTimer);
  }

  hideTimer = setTimeout(() => {
    hideTimer = undefined;

    if (!petWindow.isDestroyed()) {
      showPetWindow(petWindow);
    }
  }, HIDE_DURATION_MS);
}

function broadcastSettingsChanged(settings: AppSettings): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      try {
        window.webContents.send(SETTINGS_CHANGED_CHANNEL, settings);
      } catch {
        // A closing renderer cannot turn a committed save into a failed request.
      }
    }
  }
}

export function showPetWindow(petWindow?: BrowserWindow): void {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = undefined;
  }
  if (!petWindow || petWindow.isDestroyed()) return;
  if (process.platform === 'darwin' && app.isHidden()) app.show();
  petWindow.setIgnoreMouseEvents(false);
  petWindow.showInactive();
  // On macOS showInactive can restore visibility without emitting `show`.
  notifyPetWindowLifecycle(petWindow);
}
