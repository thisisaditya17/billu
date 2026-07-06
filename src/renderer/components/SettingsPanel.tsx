import { useEffect, useState, type KeyboardEvent } from 'react';
import packageJson from '../../../package.json';
import {
  APP_SETTINGS_LIMITS,
  type AppSettings,
  type IdleFrequency,
  type ThemePreference
} from '../../shared/settingsTypes';
import { TIMER_DURATION_LIMITS_MINUTES } from '../../shared/timerTypes';
import { settingsService } from '../services/settingsService';
import { timerService, type TimerSnapshot } from '../services/timerService';

export function SettingsPanel() {
  const [settings, setSettings] = useState<AppSettings>(() => settingsService.getSnapshot());
  const [timerSnapshot, setTimerSnapshot] = useState<TimerSnapshot>(() => timerService.getSnapshot());

  useEffect(() => {
    void settingsService.initialize();

    return settingsService.subscribe(() => {
      setSettings(settingsService.getSnapshot());
    });
  }, []);

  useEffect(() => {
    void timerService.initialize();

    return timerService.subscribe(() => {
      setTimerSnapshot(timerService.getSnapshot());
    });
  }, []);

  const updateSetting = <Key extends keyof AppSettings>(key: Key, value: AppSettings[Key]) => {
    void settingsService.update({
      ...settings,
      [key]: value
    });
  };
  const updateTimerDuration = (
    key: 'focusDurationSeconds' | 'shortBreakDurationSeconds',
    minutes: number,
    limits: { min: number; max: number }
  ) => {
    const clampedMinutes = clampMinutes(minutes, limits.min, limits.max);

    void timerService.updateSettings({
      ...timerSnapshot.settings,
      [key]: clampedMinutes * 60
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

      <section className="settings-panel" aria-label="Pomodoro settings">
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

type SettingsNumberProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix: string;
  onCommit: (value: number) => void;
};

function SettingsNumber({ label, value, min, max, suffix, onCommit }: SettingsNumberProps) {
  const [draft, setDraft] = useState(() => String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commitDraft = (nextDraft = draft) => {
    if (!nextDraft) {
      setDraft(String(value));
      return;
    }

    const nextValue = clampMinutes(Number(nextDraft), min, max);
    setDraft(String(nextValue));

    if (nextValue !== value) {
      onCommit(nextValue);
    }
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitDraft(event.currentTarget.value);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setDraft(String(value));
    }
  };

  return (
    <label className="settings-control">
      <span>
        {label}
        <strong>
          {value} {suffix}
        </strong>
      </span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        value={draft}
        onChange={(event) => {
          if (/^\d*$/.test(event.target.value)) {
            setDraft(event.target.value);
          }
        }}
        onBlur={() => commitDraft()}
        onKeyDown={handleKeyDown}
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

function secondsToMinutes(seconds: number): number {
  return Math.round(seconds / 60);
}

function clampMinutes(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, Math.round(value)));
}
