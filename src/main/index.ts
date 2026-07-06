import { app, BrowserWindow } from 'electron';
import { registerNotificationIpc } from './ipc/notificationIpc.js';
import { registerPetWindowIpc } from './ipc/petWindowIpc.js';
import { registerReminderIpc } from './ipc/reminderIpc.js';
import { hidePetForOneHour, registerSettingsIpc, showAboutDialog } from './ipc/settingsIpc.js';
import { getTimerMenuStatus, registerTimerIpc, sendTimerCommand } from './ipc/timerIpc.js';
import { registerSpriteAssetProtocol, registerSpriteAssetScheme } from './protocols/spriteAssetProtocol.js';
import { createPetWindow } from './windows/petWindow.js';
import { openReminderWindow } from './windows/reminderWindow.js';
import { getSettingsWindow, openSettingsWindow } from './windows/settingsWindow.js';

registerSpriteAssetScheme();
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let petWindow: BrowserWindow | undefined;

app.setName('Billu');

void app.whenReady().then(() => {
  registerSpriteAssetProtocol();
  registerSettingsIpc({
    openSettings: openSettingsWindow,
    getPetWindow: () => petWindow
  });
  registerPetWindowIpc(() => petWindow);
  registerTimerIpc({
    getPetWindow: () => petWindow,
    getSettingsWindow
  });
  registerNotificationIpc(() => petWindow);
  registerReminderIpc(openReminderWindow);
  petWindow = createPetWindow({
    openSettings: openSettingsWindow,
    openReminders: openReminderWindow,
    hidePetForOneHour: () => hidePetForOneHour(petWindow),
    showAbout: showAboutDialog,
    getTimerStatus: getTimerMenuStatus,
    sendTimerCommand
  });

  app.on('activate', () => {
    if (!petWindow || petWindow.isDestroyed()) {
      petWindow = createPetWindow({
        openSettings: openSettingsWindow,
        openReminders: openReminderWindow,
        hidePetForOneHour: () => hidePetForOneHour(petWindow),
        showAbout: showAboutDialog,
        getTimerStatus: getTimerMenuStatus,
        sendTimerCommand
      });
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
