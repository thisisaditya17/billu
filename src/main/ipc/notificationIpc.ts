import { BrowserWindow, Notification, ipcMain } from 'electron';
import { SHOW_NOTIFICATION_CHANNEL } from '../../shared/ipcChannels.js';
import type { NotificationRequest, NotificationResult } from '../../shared/timerTypes.js';

export function registerNotificationIpc(getPetWindow: () => BrowserWindow | undefined): void {
  ipcMain.handle(SHOW_NOTIFICATION_CHANNEL, (event, request: unknown, ...args: unknown[]): NotificationResult => {
    validatePetWindowSender(event.sender, getPetWindow);

    if (args.length > 0 || !isNotificationRequest(request) || !Notification.isSupported()) {
      return { shown: false };
    }

    try {
      new Notification({
        title: request.title,
        body: request.body,
        silent: false
      }).show();

      return { shown: true };
    } catch {
      return { shown: false };
    }
  });
}

function validatePetWindowSender(
  sender: Electron.WebContents,
  getPetWindow: () => BrowserWindow | undefined
): void {
  const petWindow = getPetWindow();
  const senderWindow = BrowserWindow.fromWebContents(sender);

  if (!petWindow || petWindow.isDestroyed() || senderWindow !== petWindow) {
    throw new Error('Notification IPC denied');
  }
}

function isNotificationRequest(value: unknown): value is NotificationRequest {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const request = value as Partial<NotificationRequest>;
  return isShortText(request.title, 80) && isShortText(request.body, 180);
}

function isShortText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}
