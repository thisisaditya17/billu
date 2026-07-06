import { BrowserWindow, ipcMain } from 'electron';
import { MOVE_PET_WINDOW_BY_CHANNEL, PET_WINDOW_LAYOUT_CHANNEL } from '../../shared/ipcChannels.js';
import type { WindowMoveDelta } from '../../shared/preloadApi.js';
import { clampPetWindowBounds, getPetWindowLayoutContext } from '../petWindowBounds.js';
import { getAppSettings } from '../store.js';

const MAX_MOVE_DELTA = 240;

export function registerPetWindowIpc(getPetWindow: () => BrowserWindow | undefined): void {
  ipcMain.handle(PET_WINDOW_LAYOUT_CHANNEL, (event, ...args: unknown[]) => {
    if (args.length > 0) {
      throw new Error('pet-window:layout does not accept arguments');
    }

    const petWindow = getPetWindow();
    const senderWindow = BrowserWindow.fromWebContents(event.sender);

    if (!petWindow || petWindow.isDestroyed() || senderWindow !== petWindow) {
      throw new Error('Pet window layout denied');
    }

    return getPetWindowLayoutContext(petWindow.getBounds(), getAppSettings().petSize);
  });

  ipcMain.handle(MOVE_PET_WINDOW_BY_CHANNEL, (event, ...args: unknown[]) => {
    if (args.length !== 1 || !isValidWindowMoveDelta(args[0])) {
      throw new Error('Invalid pet window move delta');
    }

    const petWindow = getPetWindow();
    const senderWindow = BrowserWindow.fromWebContents(event.sender);

    if (!petWindow || petWindow.isDestroyed() || senderWindow !== petWindow) {
      throw new Error('Pet window move denied');
    }

    const bounds = petWindow.getBounds();
    const settings = getAppSettings();
    const nextBounds = clampPetWindowBounds(
      {
        ...bounds,
        x: Math.round(bounds.x + args[0].deltaX),
        y: Math.round(bounds.y + args[0].deltaY)
      },
      settings.petSize
    );

    if (bounds.width === nextBounds.width && bounds.height === nextBounds.height) {
      petWindow.setPosition(nextBounds.x, nextBounds.y, false);
      return;
    }

    petWindow.setBounds(nextBounds, false);
  });
}

function isValidWindowMoveDelta(value: unknown): value is WindowMoveDelta {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const delta = value as Partial<WindowMoveDelta>;
  return isValidDelta(delta.deltaX) && isValidDelta(delta.deltaY);
}

function isValidDelta(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_MOVE_DELTA;
}
