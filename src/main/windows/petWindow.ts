import { BrowserWindow } from 'electron';
import type { Rectangle } from 'electron';
import { applyAppSettings } from '../applySettings.js';
import { getRendererUrl } from '../paths.js';
import { getAppSettings, getPetWindowBounds, setPetWindowBounds } from '../store.js';
import { showPetContextMenu, type UpdateMenuActions } from '../menu/petContextMenu.js';
import { createSecureWebPreferences } from './windowOptions.js';
import type { TimerCommand, TimerMenuStatus } from '../../shared/timerTypes.js';
import { clampPetWindowBounds, getDefaultPetWindowBounds, isVisibleOnAnyDisplay, resizePetWindowBounds } from '../petWindowBounds.js';

import { attachPetWindowEvents, notifyPetWindowLifecycle } from './petWindowEvents.js';
import type { PetCommand } from '../../shared/companionTypes.js';

const POSITION_SAVE_DELAY_MS = 300;

type PetWindowOptions = {
  openSettings: () => void;
  openCatPicker?: () => void;
  openReminders: () => void;
  hidePetForOneHour: () => void;
  showAbout: () => void;
  getTimerStatus: () => TimerMenuStatus;
  sendTimerCommand: (window: BrowserWindow, command: TimerCommand) => void;
  sendPetCommand: (window: BrowserWindow, command: PetCommand) => void;
  showPet: () => void;
  updates?: UpdateMenuActions;
};

export function createPetWindow(options: PetWindowOptions): BrowserWindow {
  const settings = getAppSettings();
  const bounds = getInitialPetBounds();
  const petWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: createSecureWebPreferences()
  });

  applyAppSettings(settings, petWindow);

  petWindow.once('ready-to-show', () => {
    petWindow.showInactive();
    notifyPetWindowLifecycle(petWindow);
  });

  petWindow.webContents.on('context-menu', () => {
    showPetContextMenu(petWindow, {
      openSettings: options.openSettings,
      openCatPicker: options.openCatPicker,
      openReminders: options.openReminders,
      hidePetForOneHour: options.hidePetForOneHour,
      showAbout: options.showAbout,
      getTimerStatus: options.getTimerStatus,
      sendTimerCommand: (command) => options.sendTimerCommand(petWindow, command),
      sendPetCommand: (command) => options.sendPetCommand(petWindow, command),
      showPet: options.showPet,
      updates: options.updates
    });
  });

  attachPositionPersistence(petWindow);
  attachPetWindowEvents(petWindow);
  void petWindow.loadURL(getRendererUrl());

  return petWindow;
}

function getInitialPetBounds(): Rectangle {
  const settings = getAppSettings();
  const savedBounds = getPetWindowBounds();
  const resizedBounds = savedBounds ? resizePetWindowBounds(savedBounds, settings.petSize) : undefined;

  if (resizedBounds && isVisibleOnAnyDisplay(resizedBounds, settings.petSize)) {
    return clampPetWindowBounds(resizedBounds, settings.petSize);
  }

  return getDefaultPetWindowBounds(settings.petSize);
}

function attachPositionPersistence(window: BrowserWindow): void {
  let saveTimer: NodeJS.Timeout | undefined;

  const scheduleSave = () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
    }

    saveTimer = setTimeout(() => {
      if (!window.isDestroyed()) {
        try {
          setPetWindowBounds(window.getBounds());
        } catch {
          // Position persistence is best effort; the next move retries a failed write.
        }
      }
    }, POSITION_SAVE_DELAY_MS);
  };

  window.on('moved', scheduleSave);
  window.once('closed', () => {
    if (saveTimer) clearTimeout(saveTimer);
  });
}
