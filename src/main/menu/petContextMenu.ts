import { app, BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron';
import type { PetCommand } from '../../shared/companionTypes.js';
import type { TimerCommand, TimerMenuStatus } from '../../shared/timerTypes.js';
import type { UpdateStatus } from '../../shared/updateTypes.js';
import { getPetDefinition, type PetDefinition } from '../../shared/petTypes.js';
import { getAppSettings, getCompanionState } from '../store.js';
import { countdownText, specialDayName, upcomingSpecialDays, type SpecialDay } from '../../shared/specialDays.js';
import { header, item, palette, separator, tidy } from './menuItems.js';

export type PetContextMenuOptions = {
  showPet: () => void;
  sendPetCommand: (command: PetCommand) => void;
  openSettings: () => void;
  openCatPicker?: () => void;
  openReminders: () => void;
  hidePetForOneHour: () => void;
  showAbout: () => void;
  getTimerStatus: () => TimerMenuStatus;
  sendTimerCommand: (command: TimerCommand) => void;
  updates?: UpdateMenuActions;
};

export type UpdateMenuActions = {
  getStatus: () => UpdateStatus;
  restart: () => void;
  check: () => void;
};

type CompanionActions = Pick<PetContextMenuOptions, 'showPet' | 'sendPetCommand'>;

const INTERACTION_SYMBOLS: Partial<Record<PetCommand, string>> = {
  nuzzle: 'hands.and.sparkles', peek: 'eyes', scoot: 'figure.walk', boop: 'pawprint.fill'
};
const SPECIAL_DAY_SYMBOLS: Record<SpecialDay['kind'], string> = {
  anniversary: 'heart.fill', birthday: 'birthday.cake', other: 'sparkles'
};

export function showPetContextMenu(parentWindow: BrowserWindow, options: PetContextMenuOptions): void {
  const menu = Menu.buildFromTemplate(createPetMenuTemplate(options));
  menu.popup({ window: parentWindow });
}

/**
 * The menu on the pet and the menu bar icon: what's happening now first (an update, a special day),
 * then play, focus and reminders, then the quieter app items. `includeShow` adds Show for the
 * menu bar icon, where the pet may be hidden.
 */
export function createPetMenuTemplate(options: PetContextMenuOptions, { includeShow = false } = {}): MenuItemConstructorOptions[] {
  const pet = getPetDefinition(getAppSettings().petId);
  const napping = getCompanionState().manualNap;
  const ready = options.updates?.getStatus().state === 'ready';
  return tidy([
    ...createUpdateMenuTemplate(options.updates),
    ...createSpecialDayMenuTemplate(options),
    header(pet.name),
    ...(includeShow ? [item('eye', { label: `Show ${pet.name}`, accelerator: 'CommandOrControl+Shift+B', click: options.showPet })] : []),
    palette('Tricks', [
      { symbol: 'heart.fill', label: `Pet ${pet.name}`, click: () => options.sendPetCommand('pet') },
      { symbol: 'hand.wave', label: pet.tricks.wave, click: () => options.sendPetCommand('wave') },
      { symbol: 'hare', label: pet.tricks.jump, click: () => options.sendPetCommand('jump') },
      { symbol: 'arrow.trianglehead.2.clockwise.rotate.90', label: pet.tricks.spin, click: () => options.sendPetCommand('spin') },
      { symbol: 'music.note', label: 'Dance', click: () => options.sendPetCommand('dance') }
    ]),
    item('teddybear', { label: 'More Play', submenu: createPlayMenuTemplate(pet, options, false) }),
    napping
      ? item('sun.max', { label: `Wake ${pet.name}`, click: () => options.sendPetCommand('wake') })
      : item('moon.zzz', { label: 'Nap Time', click: () => options.sendPetCommand('nap') }),
    separator,
    ...createTimerMenuTemplate(options),
    item('bell', { label: 'Reminders…', click: options.openReminders }),
    separator,
    item('cat', { label: 'Choose Cat…', click: options.openCatPicker ?? options.openSettings }),
    item('gearshape', { label: 'Settings…', accelerator: 'CommandOrControl+,', click: options.openSettings }),
    item('eye.slash', { label: 'Hide for an Hour', click: options.hidePetForOneHour }),
    separator,
    item('info.circle', { label: 'About Billu', click: options.showAbout }),
    ...(options.updates && !ready ? [item('arrow.down.circle', { label: 'Check for Updates…', click: options.updates.check })] : []),
    item('power', { label: 'Quit Billu', accelerator: 'CommandOrControl+Q', click: () => app.quit() })
  ]);
}

/** Companion actions for the app's menu bar menu, where every action stays listed. */
export function createCompanionMenuTemplate(options: CompanionActions): MenuItemConstructorOptions[] {
  const pet = getPetDefinition(getAppSettings().petId);
  return [
    item('eye', { label: `Show ${pet.name}`, accelerator: 'CommandOrControl+Shift+B', click: options.showPet }),
    item('heart.fill', { label: `Pet ${pet.name}`, click: () => options.sendPetCommand('pet') }),
    item('teddybear', { label: 'Play', submenu: createPlayMenuTemplate(pet, options, true) }),
    item('moon.zzz', { label: 'Nap Time', click: () => options.sendPetCommand('nap') }),
    item('sun.max', { label: `Wake ${pet.name}`, click: () => options.sendPetCommand('wake') })
  ];
}

/** Every move; the pet menu leaves out the tricks already in its icon row. */
function createPlayMenuTemplate(pet: PetDefinition, options: CompanionActions, includeTricks: boolean): MenuItemConstructorOptions[] {
  const action = (symbol: string, label: string, command: PetCommand) =>
    item(symbol, { label, click: () => options.sendPetCommand(command) });
  return [
    ...(includeTricks ? [
      action('hand.wave', pet.tricks.wave, 'wave'), action('hare', pet.tricks.jump, 'jump'),
      action('arrow.trianglehead.2.clockwise.rotate.90', pet.tricks.spin, 'spin'), separator
    ] : []),
    ...pet.interactions.map(({ label, command }) => action(INTERACTION_SYMBOLS[command] ?? 'sparkles', label, command)),
    separator,
    action('face.smiling', 'Happy', 'happy'),
    ...(includeTricks ? [action('music.note', 'Dance', 'dance')] : []),
    action('wand.and.stars', 'Surprise Me', 'surprise'),
    action('repeat', 'Little Routine', 'routine')
  ];
}

/** Only the timer controls that do something right now, under a header saying what's running. */
export function createTimerMenuTemplate(options: Pick<PetContextMenuOptions, 'getTimerStatus' | 'sendTimerCommand'>): MenuItemConstructorOptions[] {
  const status = options.getTimerStatus();
  const send = (command: TimerCommand) => () => options.sendTimerCommand(command);
  if (status.canStartFocus) {
    const minutes = status.focusDurationSeconds ? Math.round(status.focusDurationSeconds / 60) : undefined;
    return [
      header('Focus'),
      item('timer', { label: 'Start Focus Session', ...(minutes ? { sublabel: `${minutes} minutes` } : {}), click: send('startFocus') })
    ];
  }
  const onBreak = status.session === 'shortBreak' || status.session === 'longBreak';
  const left = status.remainingSeconds === undefined ? '' : ` · ${minutesLeft(status.remainingSeconds)}`;
  const title = status.canResume ? 'Paused' : onBreak ? 'On a Break' : 'Focusing';
  return [
    header(`${title}${left}`),
    status.canResume
      ? item('play.fill', { label: 'Resume', click: send('resume') })
      : item('pause.fill', { label: 'Pause', enabled: status.canPause, click: send('pause') }),
    item('forward.end', { label: onBreak ? 'Skip Break' : 'Skip to Break', enabled: status.canStop, click: send('skip') }),
    item('stop.fill', { label: 'Stop Timer', enabled: status.canStop, click: send('stop') })
  ];
}

/** The next special days within a month; today's can be celebrated again from here. */
export function createSpecialDayMenuTemplate(
  options: Pick<PetContextMenuOptions, 'sendPetCommand' | 'openSettings'>, now = new Date()
): MenuItemConstructorOptions[] {
  const upcoming = upcomingSpecialDays(getAppSettings().specialDays, now, 30).slice(0, 3);
  if (!upcoming.length) return [];
  return [
    header('Special Days'),
    ...upcoming.map(({ day, inDays }): MenuItemConstructorOptions => inDays === 0
      ? item('party.popper', { label: `Celebrate ${specialDayName(day)}`, sublabel: 'Today!', click: () => options.sendPetCommand('specialDay') })
      : item(SPECIAL_DAY_SYMBOLS[day.kind], { label: specialDayName(day), sublabel: capitalize(countdownText(inDays)), click: options.openSettings })),
    separator
  ];
}

/** Only a downloaded, verified update earns a place at the top of the menu. */
export function createUpdateMenuTemplate(updates: UpdateMenuActions | undefined): MenuItemConstructorOptions[] {
  const status = updates?.getStatus();
  if (!updates || status?.state !== 'ready') return [];
  return [
    item('sparkles', {
      label: 'Restart to Update Billu',
      sublabel: status.headline ? `${status.version} · ${status.headline}` : `Version ${status.version}`,
      click: updates.restart
    }),
    separator
  ];
}

function minutesLeft(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 1 ? 'under a minute left' : `${minutes} min left`;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
