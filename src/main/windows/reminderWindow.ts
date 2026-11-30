import { BrowserWindow } from 'electron';
import { getRendererUrl } from '../paths.js';
import { createSecureWebPreferences } from './windowOptions.js';

let reminderWindow: BrowserWindow | undefined;

export function openReminderWindow(): BrowserWindow {
  if (reminderWindow && !reminderWindow.isDestroyed()) {
    if (reminderWindow.isMinimized()) reminderWindow.restore();
    reminderWindow.show();
    reminderWindow.focus();
    return reminderWindow;
  }

  reminderWindow = new BrowserWindow({
    width: 430,
    height: 560,
    minWidth: 380,
    minHeight: 500,
    title: 'Billu Reminders',
    backgroundColor: '#fbf8ff',
    resizable: false,
    webPreferences: createSecureWebPreferences()
  });

  void reminderWindow.loadURL(getRendererUrl('#/reminders'));
  reminderWindow.on('closed', () => {
    reminderWindow = undefined;
  });

  return reminderWindow;
}
