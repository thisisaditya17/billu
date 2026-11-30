import { app, BrowserWindow } from 'electron';
import { registerNotificationIpc } from './ipc/notificationIpc.js';
import { registerPetWindowIpc } from './ipc/petWindowIpc.js';
import { registerReminderIpc } from './ipc/reminderIpc.js';
import { hidePetForOneHour, registerSettingsIpc, showAboutDialog, showPetWindow } from './ipc/settingsIpc.js';
import { getTimerMenuStatus, registerTimerIpc, sendTimerCommand } from './ipc/timerIpc.js';
import { registerSpriteAssetProtocol, registerSpriteAssetScheme } from './protocols/spriteAssetProtocol.js';
import { createPetWindow } from './windows/petWindow.js';
import { openReminderWindow } from './windows/reminderWindow.js';
import { getSettingsWindow, openCatPickerWindow, openSettingsWindow } from './windows/settingsWindow.js';

import { registerCompanionIpc, sendPetCommand } from './ipc/companionIpc.js';
import { installDesktopMenu, refreshDesktopMenu } from './menu/desktopMenu.js';
import type { PetCommand } from '../shared/companionTypes.js';
import type { UpdateMenuActions } from './menu/petContextMenu.js';
import { checkForUpdatesInteractively, getUpdateStatus, restartToUpdate, startUpdateService } from './updates/updateService.js';

registerSpriteAssetScheme();
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let petWindow: BrowserWindow | undefined;
const updates: UpdateMenuActions = {
  getStatus: getUpdateStatus,
  restart: () => { void restartToUpdate(); },
  check: () => { void checkForUpdatesInteractively(); }
};

app.setName('Billu');

void app.whenReady().then(() => {
  registerSpriteAssetProtocol();
  registerSettingsIpc({
    openSettings: openSettingsWindow,
    getPetWindow: () => petWindow,
    showPet
  });
  registerPetWindowIpc(() => petWindow);
  registerCompanionIpc();
  registerTimerIpc({
    getPetWindow: () => petWindow,
    getSettingsWindow
  });
  registerNotificationIpc(() => petWindow);
  registerReminderIpc(openReminderWindow, () => petWindow);
  showPet();
  installDesktopMenu({
    showPet,
    sendPetCommand: commandPet,
    openSettings: openSettingsWindow,
    openCatPicker: openCatPickerWindow,
    openReminders: openReminderWindow,
    hidePetForOneHour: () => hidePetForOneHour(petWindow),
    showAbout: showAboutDialog,
    getTimerStatus: getTimerMenuStatus,
    sendTimerCommand: (command) => {
      showPet();
      if (petWindow) sendTimerCommand(petWindow, command);
    },
    updates
  });
  startUpdateService({ getPetWindow: () => petWindow, onStatusChanged: refreshDesktopMenu });
  app.on('activate', showPet);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

function showPet(): void {
  if (!petWindow || petWindow.isDestroyed()) {
    petWindow = createPetWindow({
      openSettings: openSettingsWindow,
      openCatPicker: openCatPickerWindow,
      openReminders: openReminderWindow,
      hidePetForOneHour: () => hidePetForOneHour(petWindow),
      showAbout: showAboutDialog,
      getTimerStatus: getTimerMenuStatus,
      sendTimerCommand,
      sendPetCommand,
      showPet,
      updates
    });
    return;
  }
  showPetWindow(petWindow);
}

function commandPet(command: PetCommand): void {
  showPet();
  if (petWindow) sendPetCommand(petWindow, command);
}
