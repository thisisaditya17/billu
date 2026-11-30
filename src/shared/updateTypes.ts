/** Releases are published to this public GitHub repository; no account is needed to download them. */
export const UPDATE_REPOSITORY = 'thisisaditya17/billu';
export const UPDATE_MANIFEST_NAME = 'billu-update.json';
export const DEFAULT_UPDATE_FEED_URL = `https://github.com/${UPDATE_REPOSITORY}/releases/latest/download/${UPDATE_MANIFEST_NAME}`;

export type UpdateArch = 'arm64' | 'x64';

export type UpdateAsset = { file: string; sha256: string; size: number };

/** Published beside each release as billu-update.json. */
export type UpdateManifest = {
  version: string;
  headline: string;
  notes: string;
  assets: Partial<Record<UpdateArch, UpdateAsset>>;
};

export type UpdateState = 'idle' | 'checking' | 'downloading' | 'ready' | 'upToDate' | 'unavailable' | 'error';

export type UpdateStatus = {
  state: UpdateState;
  currentVersion: string;
  version?: string;
  headline?: string;
  /** Why updates cannot be installed from where Billu is running, or what went wrong. */
  detail?: string;
};

/** Sent to the pet once a downloaded update is ready to install. */
export type UpdateReadyNotice = { version: string; headline: string };

const VERSION_PATTERN = /^(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/;

export function isVersion(value: unknown): value is string {
  return typeof value === 'string' && VERSION_PATTERN.test(value);
}

/** Compares plain major.minor.patch versions; returns a positive number when `a` is newer. */
export function compareVersions(a: string, b: string): number {
  const left = a.split('.').map(Number), right = b.split('.').map(Number);
  for (let index = 0; index < 3; index++) {
    if (left[index] !== right[index]) return left[index] - right[index];
  }
  return 0;
}

/** Notes may span lines; a headline must fit in one speech bubble line. */
const isShortText = (value: unknown, max: number, multiline = false): value is string =>
  typeof value === 'string' && value.length <= max &&
  !(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(value);

export function isUpdateAsset(value: unknown): value is UpdateAsset {
  if (!isRecord(value)) return false;
  return typeof value.file === 'string' && /^[A-Za-z0-9._-]{1,120}\.zip$/.test(value.file) &&
    typeof value.sha256 === 'string' && /^[a-f0-9]{64}$/.test(value.sha256) &&
    typeof value.size === 'number' && Number.isInteger(value.size) && value.size > 0 && value.size < 2_000_000_000;
}

export function isUpdateManifest(value: unknown): value is UpdateManifest {
  if (!isRecord(value) || !isVersion(value.version) || !isShortText(value.headline, 80) ||
      !isShortText(value.notes, 4000, true) || !isRecord(value.assets)) return false;
  const assets = value.assets;
  return Object.keys(assets).length > 0 &&
    Object.entries(assets).every(([arch, asset]) => (arch === 'arm64' || arch === 'x64') && isUpdateAsset(asset));
}

export function isUpdateReadyNotice(value: unknown): value is UpdateReadyNotice {
  return isRecord(value) && isVersion(value.version) && isShortText(value.headline, 80);
}

/** The speech bubble Billu uses to mention a downloaded update. */
export function updateReadyMessage(notice: UpdateReadyNotice): string {
  return notice.headline
    ? `I learned something new: ${notice.headline}! Right-click me to update ✨`
    : `A new Billu (${notice.version}) is ready. Right-click me to update ✨`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
