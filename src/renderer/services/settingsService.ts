import { DEFAULT_APP_SETTINGS, type AppSettings } from '../../shared/settingsTypes';
import { loadAppSettings, saveAppSettings } from '../store/appStore';

type SettingsListener = () => void;
export type SettingsLoadStatus = 'loading' | 'ready' | 'error';

export class SettingsService {
  private initialized?: Promise<void>;
  private listeners = new Set<SettingsListener>();
  private settings: AppSettings = DEFAULT_APP_SETTINGS;
  private confirmedSettings: AppSettings = DEFAULT_APP_SETTINGS;
  private loadStatus: SettingsLoadStatus = 'loading';
  private unsubscribeSettingsChanged?: () => void;
  private revision = 0;
  private pendingWrites = 0;
  private writes: Promise<void> = Promise.resolve();

  getSnapshot(): AppSettings {
    return this.settings;
  }

  getLoadStatus(): SettingsLoadStatus {
    return this.loadStatus;
  }

  initialize(): Promise<void> {
    if (!this.initialized) {
      this.loadStatus = 'loading';
      this.emit();
      this.initialized = this.load().then(() => {
        this.loadStatus = 'ready';
        this.emit();
      }).catch(() => {
        this.unsubscribeSettingsChanged?.();
        this.unsubscribeSettingsChanged = undefined;
        this.initialized = undefined;
        this.loadStatus = 'error';
        this.emit();
      });
    }

    return this.initialized;
  }

  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async update(nextSettings: AppSettings): Promise<void> {
    const revision = ++this.revision;
    this.pendingWrites += 1;
    this.settings = nextSettings;
    this.emit();
    this.writes = this.writes.catch(() => undefined).then(async () => {
      try {
        const saved = await saveAppSettings(nextSettings);
        this.confirmedSettings = saved;
        if (revision === this.revision) { this.settings = saved; this.emit(); }
      } catch (error) {
        if (revision === this.revision) { this.settings = this.confirmedSettings; this.emit(); }
        throw error;
      } finally { this.pendingWrites -= 1; }
    });
    await this.writes;
  }

  private async load(): Promise<void> {
    let receivedEvent = false;
    this.unsubscribeSettingsChanged = window.billu.onSettingsChanged((settings) => {
      receivedEvent = true;
      this.confirmedSettings = settings;
      if (this.pendingWrites > 0) return;
      this.settings = settings;
      this.emit();
    });
    const loaded = await loadAppSettings();
    if (!receivedEvent) this.confirmedSettings = loaded;
    if (!receivedEvent && this.pendingWrites === 0) { this.settings = loaded; this.emit(); }
  }

  dispose(): void {
    this.unsubscribeSettingsChanged?.();
    this.unsubscribeSettingsChanged = undefined;
    this.initialized = undefined;
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const settingsService = new SettingsService();
