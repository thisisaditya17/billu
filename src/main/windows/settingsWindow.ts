import { BrowserWindow } from 'electron';
import { getRendererUrl } from '../paths.js';
import { createSecureWebPreferences } from './windowOptions.js';

let settingsWindow: BrowserWindow | undefined;

export function getSettingsWindow(): BrowserWindow | undefined {
  return settingsWindow;
}

export function openSettingsWindow(): BrowserWindow {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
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
