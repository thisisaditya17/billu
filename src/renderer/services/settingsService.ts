import { DEFAULT_APP_SETTINGS, type AppSettings } from '../../shared/settingsTypes';
import { loadAppSettings, saveAppSettings } from '../store/appStore';

type SettingsListener = () => void;

class SettingsService {
  private initialized?: Promise<void>;
  private listeners = new Set<SettingsListener>();
  private settings: AppSettings = DEFAULT_APP_SETTINGS;
  private unsubscribeSettingsChanged?: () => void;

  getSnapshot(): AppSettings {
    return this.settings;
  }

  initialize(): Promise<void> {
    if (!this.initialized) {
      this.initialized = this.load();
    }

    return this.initialized;
  }

  subscribe(listener: SettingsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async update(nextSettings: AppSettings): Promise<void> {
    this.settings = nextSettings;
    this.emit();
    this.settings = await saveAppSettings(nextSettings);
    this.emit();
  }

  private async load(): Promise<void> {
    this.settings = await loadAppSettings();
    this.emit();
    this.unsubscribeSettingsChanged = window.billu.onSettingsChanged((settings) => {
      this.settings = settings;
      this.emit();
    });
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
