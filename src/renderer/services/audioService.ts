import { toSoundAssetUrl } from '../../shared/spriteAssets';
import { settingsService } from './settingsService';

export type AudioCue = 'reminder' | 'timer';

export type AudioHandle = {
  stop: () => void;
};

type PlayAudioOptions = {
  durationMs?: number;
  loop?: boolean;
};

const audioUrls = {
  reminder: toSoundAssetUrl('reminder.mp3'),
  timer: toSoundAssetUrl('timer.mp3')
} as const satisfies Record<AudioCue, string>;
const shouldLogAudio = import.meta.env.DEV;

class AudioService {
  private activeAudio = new Set<HTMLAudioElement>();
  private unsubscribeSettings?: () => void;

  constructor() {
    this.unsubscribeSettings = settingsService.subscribe(() => {
      if (!settingsService.getSnapshot().soundEnabled) {
        this.stopAll();
      }
    });
  }

  play(cue: AudioCue, options: PlayAudioOptions = {}): AudioHandle {
    let audio: HTMLAudioElement | undefined;
    let isStopped = false;
    let stopTimer: number | undefined;
    const audioUrl = audioUrls[cue];

    const stop = () => {
      isStopped = true;

      if (stopTimer) {
        window.clearTimeout(stopTimer);
        stopTimer = undefined;
      }

      if (audio) {
        audio.pause();
        audio.currentTime = 0;
        this.activeAudio.delete(audio);
      }
    };

    void settingsService
      .initialize()
      .then(() => {
        if (isStopped || !settingsService.getSnapshot().soundEnabled) {
          return;
        }

        audio = new Audio(audioUrl);
        audio.loop = Boolean(options.loop);
        audio.preload = 'auto';
        audio.volume = 1;
        this.activeAudio.add(audio);
        audio.addEventListener('ended', stop, { once: true });

        if (shouldLogAudio) {
          console.info(`[Billu audio] playing ${cue}: ${audioUrl}`);
        }

        void audio.play().catch((error: unknown) => {
          if (shouldLogAudio) {
            console.warn(`[Billu audio] failed to play ${cue}: ${audioUrl}`, error);
          }

          stop();
        });

        if (options.durationMs) {
          stopTimer = window.setTimeout(stop, options.durationMs);
        }
      })
      .catch((error: unknown) => {
        if (shouldLogAudio) {
          console.warn(`[Billu audio] failed to initialize settings before playing ${cue}: ${audioUrl}`, error);
        }
      });

    return { stop };
  }

  stopAll(): void {
    for (const audio of this.activeAudio) {
      audio.pause();
      audio.currentTime = 0;
    }

    this.activeAudio.clear();
  }

  dispose(): void {
    this.unsubscribeSettings?.();
    this.unsubscribeSettings = undefined;
    this.stopAll();
  }
}

export const audioService = new AudioService();
