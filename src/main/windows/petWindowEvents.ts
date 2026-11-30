import { app, BrowserWindow, powerMonitor, screen, systemPreferences } from 'electron';
import { PET_LIFECYCLE_CHANGED_CHANNEL, PET_WINDOW_LAYOUT_CHANGED_CHANNEL } from '../../shared/ipcChannels.js';
import type { PetLifecycleState } from '../../shared/companionTypes.js';
import { clampPetWindowBounds, getPetWindowLayoutContext } from '../petWindowBounds.js';
import { getAppSettings } from '../store.js';

let suspended = false;
let observingPower = false;
const powerListeners = new Set<() => void>();

export function getPetLifecycle(window: BrowserWindow): PetLifecycleState {
  return { visible: window.isVisible() && (process.platform !== 'darwin' || !app.isHidden()), suspended };
}

export function notifyPetWindowLifecycle(window: BrowserWindow): void {
  if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
    window.webContents.send(PET_LIFECYCLE_CHANGED_CHANNEL, getPetLifecycle(window));
  }
}

/** Native change events keep stationary overlays free of repeating geometry IPC. */
export function attachPetWindowEvents(window: BrowserWindow): void {
  observePowerState();
  let scheduled: NodeJS.Immediate | undefined;
  let lastLayout = '';
  const sendLifecycle = () => notifyPetWindowLifecycle(window);
  const sendLayout = () => {
    scheduled = undefined;
    if (window.isDestroyed()) return;
    const layout = getPetWindowLayoutContext(window.getBounds(), getAppSettings().petSize);
    const serialized = JSON.stringify(layout);
    if (serialized === lastLayout) return;
    lastLayout = serialized;
    window.webContents.send(PET_WINDOW_LAYOUT_CHANGED_CHANNEL, layout);
  };
  const scheduleLayout = () => {
    if (!scheduled) scheduled = setImmediate(sendLayout);
  };
  const handleDisplayChange = () => {
    if (window.isDestroyed()) return;
    window.setBounds(clampPetWindowBounds(window.getBounds(), getAppSettings().petSize), false);
    scheduleLayout();
  };
  const onPowerChange = () => { sendLifecycle(); if (!suspended) scheduleLayout(); };
  const onReady = () => { lastLayout = ''; sendLifecycle(); scheduleLayout(); };
  // Floating all-workspace windows can remain page-visible when an inactive
  // macOS app is hidden. These local AppKit events cover Cmd+H and Hide Others.
  const applicationVisibilitySubscriptions = process.platform === 'darwin'
    ? ['NSApplicationDidHideNotification', 'NSApplicationDidUnhideNotification'].map((event) =>
      systemPreferences.subscribeLocalNotification(event, sendLifecycle))
    : [];

  window.on('move', scheduleLayout);
  window.on('resize', scheduleLayout);
  window.on('show', onReady);
  window.on('hide', sendLifecycle);
  window.webContents.on('did-finish-load', onReady);
  powerListeners.add(onPowerChange);
  screen.on('display-added', handleDisplayChange);
  screen.on('display-removed', handleDisplayChange);
  screen.on('display-metrics-changed', handleDisplayChange);

  window.once('closed', () => {
    if (scheduled) clearImmediate(scheduled);
    powerListeners.delete(onPowerChange);
    screen.removeListener('display-added', handleDisplayChange);
    screen.removeListener('display-removed', handleDisplayChange);
    screen.removeListener('display-metrics-changed', handleDisplayChange);
    for (const subscription of applicationVisibilitySubscriptions) {
      systemPreferences.unsubscribeLocalNotification(subscription);
    }
  });
}

function observePowerState(): void {
  if (observingPower) return;
  observingPower = true;
  const update = (next: boolean) => {
    suspended = next;
    for (const listener of powerListeners) listener();
  };
  // Track power even while no pet window exists, so reopening after wake cannot
  // inherit a stale suspended state from a window that closed during sleep.
  powerMonitor.on('suspend', () => update(true));
  powerMonitor.on('resume', () => update(false));
}
