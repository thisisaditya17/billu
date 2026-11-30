import { useEffect, useState } from 'react';
import type { AppSettings } from '../../shared/settingsTypes';
import { getPetDefinition } from '../../shared/petTypes';
import { settingsService } from '../services/settingsService';
import { companionService } from '../services/companionService';
import { SettingsSelect, SettingsToggle } from './SettingsControls';

type CompanionSettingsProps = {
  settings: AppSettings;
  onUpdate: <Key extends keyof AppSettings>(key: Key, value: AppSettings[Key]) => void;
};

export function CompanionSettings({ settings, onUpdate }: CompanionSettingsProps) {
  const pet = getPetDefinition(settings.petId);
  const affection = pet.interactions.find((item) => item.command === 'nuzzle')?.label.toLowerCase() ?? 'nuzzle';
  const [name, setName] = useState(settings.greetingName);
  const [resetMessage, setResetMessage] = useState('');
  useEffect(() => setName(settings.greetingName), [settings.greetingName]);
  const resetPersonalTouches = async () => {
    await settingsService.update({ ...settingsService.getSnapshot(), greetingName: '', favoriteTrick: 'wave' });
    await companionService.update({ lastGreetingDate: undefined });
    setResetMessage('Personal touches reset.');
  };
  return (
    <section className="settings-panel" aria-label="Companion settings">
      <SettingsSelect label="When you hover" value={settings.hoverBehavior}
        options={[["brief", "A little dance"], ["continuous", "Keep dancing"], ["off", "Stay settled"]]}
        onChange={(value) => onUpdate('hoverBehavior', value)} />
      <SettingsToggle label="Pet with gentle pointer strokes" checked={settings.pettingEnabled}
        onChange={(value) => onUpdate('pettingEnabled', value)} />
      <p className="settings-note">Move the pointer slowly back and forth over {pet.name} for happy reactions and a {affection}. You can also choose Pet {pet.name} from the menu.</p>
      <SettingsToggle label="A hello each day" checked={settings.greetingsEnabled}
        onChange={(value) => onUpdate('greetingsEnabled', value)} />
      <SettingsToggle label="Little speech bubbles" checked={settings.speechEnabled}
        onChange={(value) => onUpdate('speechEnabled', value)} />
      <SettingsSelect label="Favorite trick" value={settings.favoriteTrick}
        options={[["wave", pet.tricks.wave], ["jump", pet.tricks.jump], ["spin", pet.tricks.spin]]}
        onChange={(value) => onUpdate('favoriteTrick', value)} />
      <label className="settings-control">
        <span>Your name for greetings</span>
        <input type="text" maxLength={40} placeholder="Optional" value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={(event) => onUpdate('greetingName', event.currentTarget.value.trim())}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              setName(settings.greetingName);
              event.currentTarget.value = settings.greetingName;
              event.currentTarget.blur();
            }
          }} />
      </label>
      <SettingsToggle label="A happy hop after moving" checked={settings.settleAfterDrag}
        onChange={(value) => onUpdate('settleAfterDrag', value)} />
      <SettingsToggle label="Bedtime schedule" checked={settings.bedtimeEnabled}
        onChange={(value) => onUpdate('bedtimeEnabled', value)} />
      {settings.bedtimeEnabled && <>
        <div className="bedtime-times">
          <label className="settings-control"><span>Sleep at</span>
            <input type="time" value={settings.bedtimeStart} onChange={(event) => {
              if (event.target.value) onUpdate('bedtimeStart', event.target.value);
            }} />
          </label>
          <label className="settings-control"><span>Wake at</span>
            <input type="time" value={settings.bedtimeEnd} onChange={(event) => {
              if (event.target.value) onUpdate('bedtimeEnd', event.target.value);
            }} />
          </label>
        </div>
        <p className="settings-note">Uses your Mac’s local time. Wake {pet.name} overrides this nap; reminders keep their usual settings.{settings.bedtimeStart === settings.bedtimeEnd ? ' Choose different sleep and wake times to enable the schedule.' : ''}</p>
      </>}
      <p className="settings-note">Personal touches stay on this Mac. Right-click {pet.name} to explore Play, Nap, and Wake.</p>
      <p className="settings-note">With {pet.name} focused: {pet.interactions.map((item) => `${item.key} for ${item.label.toLowerCase()}`).join(', ')}. Click for a surprise from seven moves.</p>
      <button className="quiet-button" type="button" onClick={() => void resetPersonalTouches().catch(() => setResetMessage('Could not reset. Please try again.'))}>Reset personal touches</button>
      {resetMessage && <p className="settings-note" role="status">{resetMessage}</p>}
    </section>
  );
}
