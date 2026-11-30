import { app, dialog, net, type BrowserWindow } from 'electron';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { UPDATE_READY_CHANNEL } from '../../shared/ipcChannels.js';
import {
  compareVersions, DEFAULT_UPDATE_FEED_URL, isUpdateManifest, type UpdateArch, type UpdateStatus
} from '../../shared/updateTypes.js';
import { getAppSettings } from '../store.js';
import { downloadAsset, launchInstaller, prepareUpdate, resolveInstallTarget } from './updateInstaller.js';

const FIRST_CHECK_DELAY_MS = 45_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

type UpdateServiceOptions = {
  getPetWindow: () => BrowserWindow | undefined;
  onStatusChanged: () => void;
};

type ReadyUpdate = { appPath: string; target: string; version: string; headline: string };

let options: UpdateServiceOptions | undefined;
let status: UpdateStatus = { state: 'idle', currentVersion: app.getVersion() };
let ready: ReadyUpdate | undefined;
let installing = false;
let checking: Promise<void> | undefined;

/** A local feed lets QA exercise a packaged app without publishing a release. */
function localFeedOverride(): string | undefined {
  const value = process.env.BILLU_UPDATE_FEED;
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && (url.hostname === '127.0.0.1' || url.hostname === 'localhost') ? url.href : undefined;
  } catch { return undefined; }
}

const feedUrl = () => localFeedOverride() ?? DEFAULT_UPDATE_FEED_URL;
const updatesDirectory = () => path.join(app.getPath('userData'), 'updates');
export const getUpdateStatus = (): UpdateStatus => status;

function setStatus(next: Omit<UpdateStatus, 'currentVersion'>): void {
  status = { ...next, currentVersion: app.getVersion() };
  options?.onStatusChanged();
}

export function startUpdateService(serviceOptions: UpdateServiceOptions): void {
  options = serviceOptions;
  if (process.platform !== 'darwin' || (!app.isPackaged && !localFeedOverride())) {
    setStatus({ state: 'unavailable', detail: 'Updates are available in the installed app.' });
    return;
  }
  // Leftovers from an interrupted download are never reused.
  void rm(updatesDirectory(), { recursive: true, force: true }).catch(() => undefined);
  const automaticCheck = () => {
    if (getAppSettings().autoUpdate) void checkForUpdates();
  };
  const firstDelay = localFeedOverride() ? 1_000 : FIRST_CHECK_DELAY_MS;
  setTimeout(() => {
    automaticCheck();
    setInterval(automaticCheck, CHECK_INTERVAL_MS).unref();
  }, firstDelay).unref();
  app.on('will-quit', (event) => {
    if (!ready || installing) return;
    // Quitting is the natural moment to install; the next launch is the new version.
    event.preventDefault();
    void install(false).catch(() => { ready = undefined; }).finally(() => app.quit());
  });
}

/** Checks the feed and downloads a newer version in the background. Safe to call repeatedly. */
export function checkForUpdates(): Promise<void> {
  if (ready || installing) return Promise.resolve();
  checking ??= runCheck().finally(() => { checking = undefined; });
  return checking;
}

async function runCheck(): Promise<void> {
  setStatus({ state: 'checking' });
  try {
    const response = await net.fetch(feedUrl(), { cache: 'no-store' });
    if (response.status === 404) { setStatus({ state: 'upToDate' }); return; }
    if (!response.ok) throw new Error(`Update check failed (${response.status})`);
    const manifest: unknown = await response.json();
    if (!isUpdateManifest(manifest)) throw new Error('The update information was not valid');
    if (compareVersions(manifest.version, app.getVersion()) <= 0) { setStatus({ state: 'upToDate' }); return; }
    const asset = manifest.assets[process.arch as UpdateArch];
    if (!asset) throw new Error(`No update was published for this Mac (${process.arch})`);
    const target = await resolveInstallTarget(app.getPath('exe'));
    const update = { version: manifest.version, headline: manifest.headline };
    if ('reason' in target) { setStatus({ state: 'unavailable', ...update, detail: target.reason }); return; }

    setStatus({ state: 'downloading', ...update });
    const directory = updatesDirectory();
    const zip = await downloadAsset(new URL(asset.file, feedUrl()).href, asset, directory, (url) => net.fetch(url, { cache: 'no-store' }));
    const appPath = await prepareUpdate(zip, manifest.version, path.join(directory, 'extracted'));
    await rm(zip, { force: true });
    ready = { appPath, target: target.bundlePath, ...update };
    setStatus({ state: 'ready', ...update });
    const pet = options?.getPetWindow();
    if (pet && !pet.isDestroyed()) pet.webContents.send(UPDATE_READY_CHANNEL, update);
    if (localFeedOverride() && process.env.BILLU_UPDATE_QUIT_WHEN_READY === '1') app.quit();
  } catch (error) {
    setStatus({ state: 'error', detail: error instanceof Error ? error.message : String(error) });
  }
}

async function install(relaunch: boolean): Promise<void> {
  if (!ready || installing) return;
  installing = true;
  try {
    await launchInstaller({ pid: process.pid, appPath: ready.appPath, target: ready.target, relaunch, directory: updatesDirectory() });
  } catch (error) {
    installing = false;
    throw error;
  }
}

export async function restartToUpdate(): Promise<void> {
  try {
    await install(true);
    app.quit();
  } catch {
    dialog.showErrorBox('Billu could not update', 'The update could not be started. It will be tried again next time.');
  }
}

/** The menu's "Check for Updates…": always answers, unlike the quiet background checks. */
export async function checkForUpdatesInteractively(): Promise<void> {
  await checkForUpdates();
  const { state, version, headline, detail, currentVersion } = status;
  if (state === 'ready') {
    const { response } = await dialog.showMessageBox({
      type: 'info', buttons: ['Restart Now', 'Later'], defaultId: 0, cancelId: 1,
      message: `Billu ${version} is ready`,
      detail: `${headline ? `New: ${headline}. ` : ''}Billu will update when it restarts.`
    });
    if (response === 0) await restartToUpdate();
    return;
  }
  const messages: Partial<Record<UpdateStatus['state'], [string, string]>> = {
    upToDate: ['Billu is up to date', `You have the newest version (${currentVersion}).`],
    unavailable: ['Updates are not available here', detail ?? ''],
    error: ['Could not check for updates', `${detail ?? 'Something went wrong.'} Billu will try again later.`]
  };
  const [message, text] = messages[state] ?? ['Checking for updates', 'Billu is still working on it.'];
  await dialog.showMessageBox({ type: state === 'error' ? 'warning' : 'info', buttons: ['OK'], message, detail: text });
}
