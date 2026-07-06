import { BrowserWindow } from 'electron';
import type { Rectangle } from 'electron';
import { applyAppSettings, getPetWindowSize } from '../applySettings.js';
import { getRendererUrl } from '../paths.js';
import { getAppSettings, getPetWindowBounds, setPetWindowBounds } from '../store.js';
import { showPetContextMenu } from '../menu/petContextMenu.js';
import { createSecureWebPreferences } from './windowOptions.js';
import type { TimerCommand, TimerMenuStatus } from '../../shared/timerTypes.js';
import { clampPetWindowBounds, getDefaultPetWindowBounds, isVisibleOnAnyDisplay } from '../petWindowBounds.js';

const POSITION_SAVE_DELAY_MS = 300;

type PetWindowOptions = {
  openSettings: () => void;
  openReminders: () => void;
  hidePetForOneHour: () => void;
  showAbout: () => void;
  getTimerStatus: () => TimerMenuStatus;
  sendTimerCommand: (window: BrowserWindow, command: TimerCommand) => void;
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
  });

  petWindow.webContents.on('context-menu', () => {
    showPetContextMenu(petWindow, {
      openSettings: options.openSettings,
      openReminders: options.openReminders,
      hidePetForOneHour: options.hidePetForOneHour,
      showAbout: options.showAbout,
      getTimerStatus: options.getTimerStatus,
      sendTimerCommand: (command) => options.sendTimerCommand(petWindow, command)
    });
  });

  attachPositionPersistence(petWindow);
  void petWindow.loadURL(getRendererUrl());

  return petWindow;
}

function getInitialPetBounds(): Rectangle {
  const settings = getAppSettings();
  const size = getPetWindowSize(settings);
  const savedBounds = getPetWindowBounds();

  if (savedBounds && isVisibleOnAnyDisplay(savedBounds, settings.petSize)) {
    return clampPetWindowBounds(
      {
        ...savedBounds,
        width: size.width,
        height: size.height
      },
      settings.petSize
    );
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
        setPetWindowBounds(window.getBounds());
      }
    }, POSITION_SAVE_DELAY_MS);
  };

  window.on('moved', scheduleSave);
}
