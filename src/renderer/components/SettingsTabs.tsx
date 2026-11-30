import { useState, type KeyboardEvent } from 'react';
import type { PetDefinition } from '../../shared/petTypes';
import { toSpriteAssetUrl } from '../../shared/spriteAssets';
import '../styles/settingsTabs.css';

/** Each section has its own colour (see settingsTabs.css), icon and a little line in Billu's voice. */
export const SETTINGS_TABS = [
  { id: 'appearance', label: 'Look', tagline: (name: string) => `Dress-up time for ${name}!` },
  { id: 'companion', label: 'Companion', tagline: (name: string) => `How cuddly should ${name} be?` },
  { id: 'days', label: 'Special days', tagline: () => 'Anniversaries, birthdays, sparkles' },
  { id: 'focus', label: 'Focus', tagline: () => 'Let’s get cozy and productive' },
  { id: 'app', label: 'App', tagline: () => 'The behind-the-scenes bits' }
] as const;

export type SettingsTab = typeof SETTINGS_TABS[number]['id'];

const ICONS: Record<SettingsTab, string> = {
  appearance: 'M12 3a9 9 0 1 0 0 18c1.1 0 1.7-.8 1.7-1.7 0-.9-.6-1.3-.6-2.1 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.8 17 3 12 3zM7.5 11.5h.01M9.5 7.5h.01M14.5 7.5h.01',
  companion: 'M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z',
  days: 'M4 21h16M5.5 21v-6.5A2.5 2.5 0 0 1 8 12h8a2.5 2.5 0 0 1 2.5 2.5V21M5.5 16.5c1.6 1.2 3.2 1.2 4.4 0 1.3-1.2 2.9-1.2 4.2 0 1.2 1.2 2.8 1.2 4.4 0M12 12V8.5M12 6c.9-.9.9-2 0-3-.9 1-.9 2.1 0 3z',
  focus: 'M7 3h10M7 21h10M8.5 3v2.6c0 2 1.4 3.6 3.5 6.4 2.1-2.8 3.5-4.4 3.5-6.4V3M8.5 21v-2.6c0-2 1.4-3.6 3.5-6.4 2.1 2.8 3.5 4.4 3.5 6.4V21',
  app: 'M11 3.5l1.7 4.3 4.3 1.7-4.3 1.7L11 15.5l-1.7-4.3L5 9.5l4.3-1.7zM18 14.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z'
};

type SettingsTabsProps = {
  selected: SettingsTab;
  onSelect: (tab: SettingsTab) => void;
};

/** The row of colour bubbles; arrow keys, Home and End move between them like any tab list. */
export function SettingsTabs({ selected, onSelect }: SettingsTabsProps) {
  const move = (event: KeyboardEvent, index: number) => {
    const count = SETTINGS_TABS.length;
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1
      : event.key === 'ArrowRight' ? (index + 1) % count : event.key === 'ArrowLeft' ? (index - 1 + count) % count : -1;
    if (target < 0) return;
    event.preventDefault();
    onSelect(SETTINGS_TABS[target].id);
    document.getElementById(`tab-${SETTINGS_TABS[target].id}`)?.focus();
  };

  return (
    <nav className="settings-tabs" aria-label="Settings sections" role="tablist">
      {SETTINGS_TABS.map(({ id, label }, index) => (
        <button key={id} id={`tab-${id}`} type="button" role="tab" data-tone={id}
          aria-selected={selected === id} aria-controls="settings-content" tabIndex={selected === id ? 0 : -1}
          onClick={() => onSelect(id)} onKeyDown={(event) => move(event, index)}>
          <span className="settings-tab-bubble" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d={ICONS[id]} /></svg>
          </span>
          <span className="settings-tab-label">{label}</span>
          <svg className="settings-tab-paw" viewBox="0 0 20 16" aria-hidden="true">
            <ellipse cx="10" cy="11" rx="4.2" ry="3.4" /><circle cx="4.4" cy="6.6" r="1.7" />
            <circle cx="8" cy="3.4" r="1.8" /><circle cx="12" cy="3.4" r="1.8" /><circle cx="15.6" cy="6.6" r="1.7" />
          </svg>
        </button>
      ))}
    </nav>
  );
}

/** The chosen cat's own thumbnail from its sprite pack, peeking over the tab tray; it pops up again on each tab. */
export function SettingsPeek({ pet, tab }: { pet: PetDefinition; tab: SettingsTab }) {
  const [missing, setMissing] = useState<string>();
  if (missing === pet.id) return null;
  return (
    <span className="settings-peek" data-pet={pet.id} aria-hidden="true">
      <img key={`${pet.id}-${tab}`} src={toSpriteAssetUrl(pet.thumbnailPath, pet.id)} alt="" width={76} height={76}
        draggable={false} onError={() => setMissing(pet.id)} />
    </span>
  );
}
