import { useEffect, useState } from 'react';
import { BilluPet } from './components/BilluPet';
import { ReminderPanel } from './components/ReminderPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { settingsService } from './services/settingsService';

export function App() {
  const [theme, setTheme] = useState(() => settingsService.getSnapshot().theme);

  useEffect(() => {
    void settingsService.initialize();

    return settingsService.subscribe(() => {
      setTheme(settingsService.getSnapshot().theme);
    });
  }, []);

  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => { document.documentElement.dataset.theme = theme === 'system' ? query.matches ? 'dark' : 'light' : theme; };
    applyTheme();
    query.addEventListener('change', applyTheme);
    return () => query.removeEventListener('change', applyTheme);
  }, [theme]);

  if (window.location.hash === '#/settings') {
    return <SettingsPanel />;
  }

  if (window.location.hash === '#/reminders') {
    return <ReminderPanel />;
  }

  return <BilluPet />;
}
