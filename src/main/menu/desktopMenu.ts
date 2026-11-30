import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions } from 'electron';
import path from 'node:path';
import { getSpritePackPath } from '../paths.js';
import { createCompanionMenuTemplate, createPetMenuTemplate, type PetContextMenuOptions } from './petContextMenu.js';
import { getPetDefinition } from '../../shared/petTypes.js';
import { getAppSettings } from '../store.js';
import { item } from './menuItems.js';

let tray: Tray | undefined;
let menuOptions: PetContextMenuOptions | undefined;

export function installDesktopMenu(options: PetContextMenuOptions): void {
  menuOptions = options;
  // Use an intact frame from the original pack as the app's recovery menu icon.
  const icon = nativeImage.createFromPath(path.join(getSpritePackPath(), 'frames/idle/frame_000.png'));
  tray = new Tray(icon.resize({ width: 22, height: 22 }));
  const popUp = () => tray?.popUpContextMenu(Menu.buildFromTemplate(createPetMenuTemplate(options, { includeShow: true })));
  tray.on('click', popUp);
  tray.on('right-click', popUp);
  app.once('before-quit', () => { tray?.destroy(); tray = undefined; menuOptions = undefined; });
  refreshDesktopMenu();
}

export function refreshDesktopMenu(): void {
  const options = menuOptions;
  if (!options) return;
  const template: MenuItemConstructorOptions[] = [];
  if (process.platform === 'darwin') {
    template.push({
      label: 'Billu',
      submenu: [
        { label: 'About Billu', click: options.showAbout },
        ...(options.updates ? [updateAppMenuItem(options)] : []),
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'CommandOrControl+,', click: options.openSettings },
        { type: 'separator' },
        { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' },
        { type: 'separator' }, { role: 'quit' }
      ]
    });
  }
  template.push({
    label: 'Companion',
    submenu: [
      ...createCompanionMenuTemplate(options),
      { type: 'separator' },
      item('cat', { label: 'Choose Cat…', click: options.openCatPicker ?? options.openSettings }),
      item('bell', { label: 'Reminders…', click: options.openReminders }),
      item('gearshape', { label: 'Settings…', click: options.openSettings }),
      item('eye.slash', { label: 'Hide for an Hour', click: options.hidePetForOneHour }),
      ...(process.platform === 'darwin' ? [] : [{ role: 'quit' } as MenuItemConstructorOptions])
    ]
  });
  template.push({ role: 'editMenu' });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  tray?.setToolTip(`Billu — ${getPetDefinition(getAppSettings().petId).name}`);
}

function updateAppMenuItem(options: PetContextMenuOptions): MenuItemConstructorOptions {
  const updates = options.updates!;
  const status = updates.getStatus();
  return status.state === 'ready'
    ? { label: `Restart to Update (${status.version})`, click: updates.restart }
    : { label: 'Check for Updates…', click: updates.check };
}
