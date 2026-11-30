import { useEffect, useState } from 'react';
import { CompanionSettings } from './CompanionSettings';
import { CatPicker } from './CatPicker';
import { SETTINGS_TABS, SettingsPeek, SettingsTabs, type SettingsTab } from './SettingsTabs';
import { SpecialDaysSettings } from './SpecialDaysSettings';
import { SettingsRange, SettingsNumber, SettingsToggle, SettingsSelect, secondsToMinutes, clampMinutes } from './SettingsControls';
import packageJson from '../../../package.json';
import {
  APP_SETTINGS_LIMITS,
  type AppSettings,
  type IdleFrequency,
  type ThemePreference
} from '../../shared/settingsTypes';
import { TIMER_DURATION_LIMITS_MINUTES } from '../../shared/timerTypes';
import { getPetDefinition } from '../../shared/petTypes';
import { settingsService } from '../services/settingsService';
import { timerService, type TimerSnapshot } from '../services/timerService';

export function SettingsPanel() {
  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [settings, setSettings] = useState<AppSettings>(() => settingsService.getSnapshot());
  const [loadStatus, setLoadStatus] = useState(() => settingsService.getLoadStatus());
  const [saveError, setSaveError] = useState('');
  const [timerSnapshot, setTimerSnapshot] = useState<TimerSnapshot>(() => timerService.getSnapshot());
  const [timerReady, setTimerReady] = useState(false);
  const [timerLoadError, setTimerLoadError] = useState('');
  const [timerLoadAttempt, setTimerLoadAttempt] = useState(0);
  const pet = getPetDefinition(settings.petId);

  useEffect(() => window.billu.onChooseCat(() => {
    setTab('appearance');
    document.getElementById('tab-appearance')?.focus();
  }), []);

  useEffect(() => {
    const unsubscribe = settingsService.subscribe(() => {
      setSettings(settingsService.getSnapshot());
      setLoadStatus(settingsService.getLoadStatus());
    });
    void settingsService.initialize();
    return unsubscribe;
  }, []);

  useEffect(() => {
    let mounted = true;
    const unsubscribe = timerService.subscribe(() => {
      setTimerSnapshot(timerService.getSnapshot());
    });
    setTimerLoadError('');
    void timerService.initialize().then(() => { if (mounted) setTimerReady(true); })
      .catch(() => { if (mounted) { setTimerReady(false); setTimerLoadError('Could not load your timer preferences.'); } });
    return () => { mounted = false; unsubscribe(); };
  }, [timerLoadAttempt]);

  const updateSetting = <Key extends keyof AppSettings>(key: Key, value: AppSettings[Key]) => {
    setSaveError('');
    void settingsService.update({
      ...settingsService.getSnapshot(),
      [key]: value
    }).catch(() => setSaveError('Could not save your setting. Please try again.'));
  };
  const updateTimerDuration = async (
    key: 'focusDurationSeconds' | 'shortBreakDurationSeconds',
    minutes: number,
    limits: { min: number; max: number }
  ) => {
    const clampedMinutes = clampMinutes(minutes, limits.min, limits.max);

    setSaveError('');
    try {
      await timerService.updateSettings({ ...timerService.getSnapshot().settings, [key]: clampedMinutes * 60 });
    } catch (error) {
      setSaveError('Could not save your timer setting. Please try again.');
      throw error;
    }
  };

  return (
    <main className="settings-window" data-tone={tab} data-reduced-motion={settings.reducedMotion}>
      <div className="settings-hero">
        <header className="settings-header">
          <h1>Billu Settings</h1>
          <p>{SETTINGS_TABS.find(({ id }) => id === tab)?.tagline(pet.name)}</p>
        </header>
        <div className="settings-tray">
          <SettingsPeek pet={pet} tab={tab} />
          <SettingsTabs selected={tab} onSelect={setTab} />
        </div>
      </div>
      {loadStatus !== 'ready' && <div className="settings-load-message" role="status">
        <p className="settings-note">{loadStatus === 'loading' ? 'Loading your preferences…' : 'Could not load your preferences.'}</p>
        {loadStatus === 'error' && <button className="quiet-button" type="button"
          onClick={() => void settingsService.initialize()}>Try again</button>}
      </div>}
      {saveError && <p className="settings-save-error" role="alert">{saveError}</p>}
      <div id="settings-content" role="tabpanel" aria-labelledby={`tab-${tab}`}>
      <fieldset className="settings-fields" disabled={loadStatus !== 'ready'} aria-label="Preferences">
      {tab === 'appearance' && <section className="settings-panel" aria-label="Pet settings">
        <CatPicker selectedPetId={settings.petId} disabled={loadStatus !== 'ready'}
          onSelect={(petId) => settingsService.update({ ...settingsService.getSnapshot(), petId })} />
        <SettingsRange
          label="Pet size"
          value={settings.petSize}
          min={APP_SETTINGS_LIMITS.petSize.min}
          max={APP_SETTINGS_LIMITS.petSize.max}
          step={8}
          suffix="px"
          onChange={(value) => updateSetting('petSize', value)}
        />
        <SettingsRange
          label="Animation speed"
          value={settings.animationSpeed}
          min={APP_SETTINGS_LIMITS.animationSpeed.min}
          max={APP_SETTINGS_LIMITS.animationSpeed.max}
          step={0.05}
          suffix="x"
          onChange={(value) => updateSetting('animationSpeed', Number(value.toFixed(2)))}
        />
        <SettingsSelect<IdleFrequency>
          label="Idle behavior"
          value={settings.idleFrequency}
          options={[
            ['off', 'Off'],
            ['low', 'Low'],
            ['normal', 'Normal'],
            ['high', 'High']
          ]}
          onChange={(value) => updateSetting('idleFrequency', value)}
        />
        <SettingsToggle label="Reduce motion" checked={settings.reducedMotion}
          onChange={(value) => updateSetting('reducedMotion', value)} />
        <p className="settings-note">{pet.name} also follows your Mac’s reduced motion preference.</p>
      </section>}
      {tab === 'companion' && <CompanionSettings settings={settings} onUpdate={updateSetting} />}
      {tab === 'days' && <SpecialDaysSettings settings={settings} onUpdate={(days) => updateSetting('specialDays', days)} />}
      {tab === 'focus' && <section className="settings-panel" aria-label="Pomodoro settings">
        {!timerReady && <div className="settings-load-message" role="status">
          <p className="settings-note">{timerLoadError || 'Loading timer preferences…'}</p>
          {timerLoadError && <button className="quiet-button" type="button" onClick={() => setTimerLoadAttempt((value) => value + 1)}>Try again</button>}
        </div>}
        <fieldset className="settings-fields" disabled={!timerReady} aria-label="Timer durations">
        <SettingsNumber
          label="Focus duration"
          value={secondsToMinutes(timerSnapshot.settings.focusDurationSeconds)}
          min={TIMER_DURATION_LIMITS_MINUTES.focus.min}
          max={TIMER_DURATION_LIMITS_MINUTES.focus.max}
          suffix="minutes"
          onCommit={(value) =>
            updateTimerDuration('focusDurationSeconds', value, TIMER_DURATION_LIMITS_MINUTES.focus)
          }
        />
        <SettingsNumber
          label="Rest duration"
          value={secondsToMinutes(timerSnapshot.settings.shortBreakDurationSeconds)}
          min={TIMER_DURATION_LIMITS_MINUTES.shortBreak.min}
          max={TIMER_DURATION_LIMITS_MINUTES.shortBreak.max}
          suffix="minutes"
          onCommit={(value) =>
            updateTimerDuration('shortBreakDurationSeconds', value, TIMER_DURATION_LIMITS_MINUTES.shortBreak)
          }
        />
        <p className="settings-note">Changes apply to the next focus or rest session.</p>
        </fieldset>
        <SettingsSelect label="While you focus" value={settings.focusRest}
          options={[["sleepy", "Rest quietly"], ["idle", "Keep me company"]]}
          onChange={(value) => updateSetting('focusRest', value)} />
      </section>}
      {tab === 'app' && <section className="settings-panel" aria-label="App settings">
        <SettingsToggle
          label="Always on top"
          checked={settings.alwaysOnTop}
          onChange={(value) => updateSetting('alwaysOnTop', value)}
        />
        <SettingsToggle
          label="Launch at login"
          checked={settings.launchAtLogin}
          onChange={(value) => updateSetting('launchAtLogin', value)}
        />
        <SettingsToggle
          label="Notifications"
          checked={settings.notificationsEnabled}
          onChange={(value) => updateSetting('notificationsEnabled', value)}
        />
        <SettingsToggle
          label="Sound"
          checked={settings.soundEnabled}
          onChange={(value) => updateSetting('soundEnabled', value)}
        />
        <SettingsToggle
          label="Get updates automatically"
          checked={settings.autoUpdate}
          onChange={(value) => updateSetting('autoUpdate', value)}
        />
        <SettingsSelect<ThemePreference>
          label="Theme"
          value={settings.theme}
          options={[
            ['system', 'System'],
            ['light', 'Light'],
            ['dark', 'Dark']
          ]}
          onChange={(value) => updateSetting('theme', value)}
        />
      </section>}
      </fieldset>
      </div>

      <section className="settings-about" aria-label="About Billu">
        <div>
          <strong>Billu</strong>
          <span>Version {packageJson.version}</span>
        </div>
        <p>A tiny desktop companion. New versions download quietly and install the next time {pet.name} restarts.</p>
      </section>
    </main>
  );
}
