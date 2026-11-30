import { BrowserWindow, ipcMain } from 'electron';
import { COMPANION_CHANGED_CHANNEL, COMPANION_LOAD_CHANNEL, COMPANION_SAVE_CHANNEL, PET_COMMAND_CHANNEL, PET_COMMAND_LISTENING_CHANNEL } from '../../shared/ipcChannels.js';
import { isCompanionState, type PetCommand } from '../../shared/companionTypes.js';
import { getCompanionState, setCompanionState } from '../store.js';

type CommandReceiver = { listening: boolean; pending?: PetCommand };
const commandReceivers = new Map<BrowserWindow, CommandReceiver>();

export function registerCompanionIpc(): void {
  ipcMain.handle(PET_COMMAND_LISTENING_CHANNEL, (event, listening: unknown, ...args: unknown[]) => {
    const window = validateSender(event.sender);
    if (args.length !== 0 || typeof listening !== 'boolean') throw new Error('Invalid pet command subscription');
    const receiver = getCommandReceiver(window);
    receiver.listening = listening;
    if (listening && receiver.pending) {
      const command = receiver.pending;
      receiver.pending = undefined;
      window.webContents.send(PET_COMMAND_CHANNEL, command);
    }
  });
  ipcMain.handle(COMPANION_LOAD_CHANNEL, (event, ...args: unknown[]) => {
    validateSender(event.sender);
    if (args.length !== 0) throw new Error('companion:load does not accept arguments');
    return getCompanionState();
  });
  ipcMain.handle(COMPANION_SAVE_CHANNEL, (event, value: unknown, ...args: unknown[]) => {
    validateSender(event.sender);
    if (args.length !== 0 || !isCompanionState(value)) throw new Error('Invalid companion state');
    const state = setCompanionState(value);
    for (const window of BrowserWindow.getAllWindows()) {
      if (window.isDestroyed()) continue;
      try {
        window.webContents.send(COMPANION_CHANGED_CHANNEL, state);
      } catch {
        // Continue notifying live windows if another renderer closes during delivery.
      }
    }
    return state;
  });
}

export function sendPetCommand(window: BrowserWindow, command: PetCommand): void {
  if (window.isDestroyed() || window.webContents.isDestroyed()) return;
  const receiver = getCommandReceiver(window);
  if (receiver.listening) window.webContents.send(PET_COMMAND_CHANNEL, command);
  else receiver.pending = command;
}

function getCommandReceiver(window: BrowserWindow): CommandReceiver {
  const current = commandReceivers.get(window);
  if (current) return current;
  const receiver: CommandReceiver = { listening: false };
  commandReceivers.set(window, receiver);
  window.webContents.on('did-start-loading', () => { receiver.listening = false; });
  window.webContents.on('render-process-gone', () => { receiver.listening = false; });
  window.webContents.once('destroyed', () => commandReceivers.delete(window));
  window.once('closed', () => commandReceivers.delete(window));
  return receiver;
}

function validateSender(sender: Electron.WebContents): BrowserWindow {
  const window = BrowserWindow.fromWebContents(sender);
  if (!window || window.isDestroyed()) throw new Error('Companion IPC denied');
  return window;
}
