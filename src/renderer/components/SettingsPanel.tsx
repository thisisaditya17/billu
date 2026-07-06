import { useEffect, useState } from 'react';
import packageJson from '../../../package.json';
import {
  APP_SETTINGS_LIMITS,
  type AppSettings,
  type IdleFrequency,
  type ThemePreference
} from '../../shared/settingsTypes';
import { settingsService } from '../services/settingsService';

export function SettingsPanel() {
  const [settings, setSettings] = useState<AppSettings>(() => settingsService.getSnapshot());

  useEffect(() => {
    void settingsService.initialize();

    return settingsService.subscribe(() => {
      setSettings(settingsService.getSnapshot());
    });
  }, []);

  const updateSetting = <Key extends keyof AppSettings>(key: Key, value: AppSettings[Key]) => {
    void settingsService.update({
      ...settings,
      [key]: value
    });
  };

  return (
    <main className="settings-window">
      <header className="settings-header">
        <h1>Billu Settings</h1>
        <p>A few gentle ways to make Billu feel right.</p>
      </header>

      <section className="settings-panel" aria-label="Pet settings">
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
      </section>

      <section className="settings-panel" aria-label="App settings">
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
          note="Placeholder"
          onChange={(value) => updateSetting('soundEnabled', value)}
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
      </section>

      <section className="settings-about" aria-label="About Billu">
        <div>
          <strong>Billu</strong>
          <span>Version {packageJson.version}</span>
        </div>
        <p>A tiny desktop companion.</p>
      </section>
    </main>
  );
}

type SettingsRangeProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (value: number) => void;
};

function SettingsRange({ label, value, min, max, step, suffix, onChange }: SettingsRangeProps) {
  return (
    <label className="settings-control">
      <span>
        {label}
        <strong>
          {value}
          {suffix}
        </strong>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

type SettingsToggleProps = {
  label: string;
  checked: boolean;
  note?: string;
  onChange: (checked: boolean) => void;
};

function SettingsToggle({ label, checked, note, onChange }: SettingsToggleProps) {
  return (
    <label className="settings-toggle">
      <span>
        {label}
        {note && <em>{note}</em>}
      </span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

type SettingsSelectProps<Value extends string> = {
  label: string;
  value: Value;
  options: Array<[Value, string]>;
  onChange: (value: Value) => void;
};

function SettingsSelect<Value extends string>({ label, value, options, onChange }: SettingsSelectProps<Value>) {
  return (
    <label className="settings-control">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as Value)}>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
