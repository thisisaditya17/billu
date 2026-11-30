import { useEffect, useState, useSyncExternalStore } from 'react';
import type { PetLifecycleState } from '../../shared/companionTypes';
import { settingsService } from '../services/settingsService';
import { companionService } from '../services/companionService';
import { timerService } from '../services/timerService';
import { startRetryingTask } from './retryTask';

const subscribeSettings = (listener: () => void) => settingsService.subscribe(listener);
const getSettings = () => settingsService.getSnapshot();
const subscribeTimer = (listener: () => void) => timerService.subscribe(listener);
const getFocusing = () => timerService.getSnapshot().mode === 'focus';

export function usePetEnvironment() {
  const settings = useSyncExternalStore(subscribeSettings, getSettings);
  const companion = useSyncExternalStore(companionService.subscribe, companionService.getSnapshot);
  const focusing = useSyncExternalStore(subscribeTimer, getFocusing);
  const [lifecycle, setLifecycle] = useState<PetLifecycleState>({ visible: false, suspended: false });
  const [systemReducedMotion, setSystemReducedMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let receivedEvent = false;
    const unsubscribe = window.billu.onPetLifecycleChanged((state) => {
      receivedEvent = true;
      setLifecycle(state);
    });
    const stopRetrying = startRetryingTask(() => Promise.all([
      settingsService.initialize(), companionService.initialize(), timerService.initialize(),
      window.billu.getPetLifecycle()
    ]), ([, , , state]) => {
      if (!receivedEvent) setLifecycle(state);
      if (settingsService.getLoadStatus() !== 'ready') return false;
      setReady(true);
      return true;
    });
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setSystemReducedMotion(query.matches);
    query.addEventListener('change', onChange);
    return () => { stopRetrying(); unsubscribe(); query.removeEventListener('change', onChange); };
  }, []);

  return { settings, companion, focusing, lifecycle, ready, reducedMotion: settings.reducedMotion || systemReducedMotion };
}
