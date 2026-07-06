import { app, BrowserWindow, Menu } from 'electron';
import type { TimerCommand, TimerMenuStatus } from '../../shared/timerTypes.js';

type PetContextMenuOptions = {
  openSettings: () => void;
  openReminders: () => void;
  hidePetForOneHour: () => void;
  showAbout: () => void;
  getTimerStatus: () => TimerMenuStatus;
  sendTimerCommand: (command: TimerCommand) => void;
};

export function showPetContextMenu(parentWindow: BrowserWindow, options: PetContextMenuOptions): void {
  const timerStatus = options.getTimerStatus();
  const menu = Menu.buildFromTemplate([
    {
      label: 'Start Focus Timer',
      enabled: timerStatus.canStartFocus,
      click: () => options.sendTimerCommand('startFocus')
    },
    {
      label: 'Pause Timer',
      enabled: timerStatus.canPause,
      click: () => options.sendTimerCommand('pause')
    },
    {
      label: 'Resume Timer',
      enabled: timerStatus.canResume,
      click: () => options.sendTimerCommand('resume')
    },
    {
      label: 'Stop Timer',
      enabled: timerStatus.canStop,
      click: () => options.sendTimerCommand('stop')
    },
    {
      label: 'Skip Session',
      enabled: timerStatus.canStop,
      click: () => options.sendTimerCommand('skip')
    },
    { type: 'separator' },
    {
      label: 'Create Reminder',
      click: options.openReminders
    },
    {
      label: 'Show Reminders',
      click: options.openReminders
    },
    { type: 'separator' },
    {
      label: 'Settings',
      click: options.openSettings
    },
    {
      label: 'Hide for 1 hour',
      click: options.hidePetForOneHour
    },
    {
      label: 'About',
      click: options.showAbout
    },
    { type: 'separator' },
    {
      label: 'Quit',
      accelerator: 'CommandOrControl+Q',
      click: () => app.quit()
    }
  ]);

  menu.popup({ window: parentWindow });
}
