import { BrowserWindow } from 'electron';
import { getRendererUrl } from '../paths.js';
import { createSecureWebPreferences } from './windowOptions.js';
import { SETTINGS_CHOOSE_CAT_CHANNEL } from '../../shared/ipcChannels.js';

let settingsWindow: BrowserWindow | undefined;

export function getSettingsWindow(): BrowserWindow | undefined {
  return settingsWindow;
}

export function openCatPickerWindow(): BrowserWindow {
  const existing = settingsWindow && !settingsWindow.isDestroyed();
  const window = openSettingsWindow();
  // New or reloading Settings windows already start on Look.
  if (existing && !window.webContents.isLoadingMainFrame()) {
    window.webContents.send(SETTINGS_CHOOSE_CAT_CHANNEL);
  }
  return window;
}

export function openSettingsWindow(): BrowserWindow {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.show();
    settingsWindow.focus();
    return settingsWindow;
  }

  settingsWindow = new BrowserWindow({
    width: 380,
    height: 520,
    minWidth: 340,
    minHeight: 460,
    title: 'Billu Settings',
    backgroundColor: '#fbf8ff',
    resizable: false,
    webPreferences: createSecureWebPreferences()
  });

  void settingsWindow.loadURL(getRendererUrl('#/settings'));
  settingsWindow.on('closed', () => {
    settingsWindow = undefined;
  });

  return settingsWindow;
}
