import { BrowserWindow, ipcMain } from 'electron';
import { MOVE_PET_WINDOW_BY_CHANNEL, PET_LIFECYCLE_CHANNEL, PET_POINTER_INTERACTIVE_CHANNEL, PET_WINDOW_LAYOUT_CHANNEL } from '../../shared/ipcChannels.js';
import type { WindowMoveDelta } from '../../shared/preloadApi.js';
import { clampPetWindowBounds, getPetWindowLayoutContext } from '../petWindowBounds.js';
import { getAppSettings } from '../store.js';
import { getPetLifecycle } from '../windows/petWindowEvents.js';

const MAX_MOVE_DELTA = 240;

export function registerPetWindowIpc(getPetWindow: () => BrowserWindow | undefined): void {
  const requirePetWindow = (sender: Electron.WebContents): BrowserWindow => {
    const window = getPetWindow();
    if (!window || window.isDestroyed() || BrowserWindow.fromWebContents(sender) !== window) {
      throw new Error('Pet window IPC denied');
    }
    return window;
  };
  ipcMain.handle(PET_LIFECYCLE_CHANNEL, (event, ...args: unknown[]) => {
    if (args.length !== 0) throw new Error('pet-window:lifecycle does not accept arguments');
    return getPetLifecycle(requirePetWindow(event.sender));
  });
  ipcMain.handle(PET_POINTER_INTERACTIVE_CHANNEL, (event, interactive: unknown, ...args: unknown[]) => {
    const window = requirePetWindow(event.sender);
    if (args.length !== 0 || typeof interactive !== 'boolean') throw new Error('Invalid pointer interaction hint');
    // Forwarded motion allows transparent margins to pass clicks to the desktop.
    // Other platforms retain hit testing so Billu stays accessible.
    if (process.platform === 'darwin' || process.platform === 'win32') {
      window.setIgnoreMouseEvents(!interactive, { forward: true });
    }
  });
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
