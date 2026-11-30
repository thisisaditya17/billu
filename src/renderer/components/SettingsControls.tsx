import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

type SettingsRangeProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix: string;
  onChange: (value: number) => void;
};

export function SettingsRange({ label, value, min, max, step, suffix, onChange }: SettingsRangeProps) {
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
  onCommit: (value: number) => void | Promise<void>;
};

export function SettingsNumber({ label, value, min, max, suffix, onCommit }: SettingsNumberProps) {
  const [draft, setDraft] = useState(() => String(value));
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const confirmed = useRef(value);
  confirmed.current = value;

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commitDraft = async (nextDraft = draft) => {
    if (pending.current) return;
    if (!nextDraft) {
      setDraft(String(value));
      return;
    }

    const nextValue = clampMinutes(Number(nextDraft), min, max);
    setDraft(String(nextValue));

    if (nextValue !== value) {
      pending.current = true;
      setSaving(true);
      try { await onCommit(nextValue); }
      catch { setDraft(String(confirmed.current)); }
      finally { pending.current = false; setSaving(false); }
    }
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commitDraft(event.currentTarget.value);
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
        readOnly={saving}
        aria-busy={saving}
        onChange={(event) => {
          if (/^\d*$/.test(event.target.value)) {
            setDraft(event.target.value);
          }
        }}
        onBlur={() => { void commitDraft(); }}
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

export function SettingsToggle({ label, checked, note, onChange }: SettingsToggleProps) {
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

export function SettingsSelect<Value extends string>({ label, value, options, onChange }: SettingsSelectProps<Value>) {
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

export function secondsToMinutes(seconds: number): number {
  return Math.round(seconds / 60);
}

export function clampMinutes(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(max, Math.max(min, Math.round(value)));
}
