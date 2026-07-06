export type SpeechBubbleMessage = {
  id: number;
  text: string;
  durationMs: number;
};

type SpeechBubbleListener = () => void;

const DEFAULT_MESSAGE_DURATION_MS = 3600;

class SpeechBubbleService {
  private currentMessage?: SpeechBubbleMessage;
  private listeners = new Set<SpeechBubbleListener>();
  private messageId = 0;
  private queue: SpeechBubbleMessage[] = [];
  private timerId?: number;

  getSnapshot(): SpeechBubbleMessage | undefined {
    return this.currentMessage;
  }

  subscribe(listener: SpeechBubbleListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  enqueue(text: string, durationMs = DEFAULT_MESSAGE_DURATION_MS): void {
    const normalizedText = text.trim();

    if (!normalizedText) {
      return;
    }

    this.queue.push({
      id: this.messageId + 1,
      text: normalizedText,
      durationMs
    });
    this.messageId += 1;
    this.showNextIfIdle();
  }

  dismissCurrent(): void {
    if (this.timerId) {
      window.clearTimeout(this.timerId);
      this.timerId = undefined;
    }

    this.currentMessage = undefined;
    this.emit();
    this.showNextIfIdle();
  }

  private showNextIfIdle(): void {
    if (this.currentMessage || this.queue.length === 0) {
      return;
    }

    this.currentMessage = this.queue.shift();
    this.emit();

    if (this.currentMessage) {
      this.timerId = window.setTimeout(() => this.dismissCurrent(), this.currentMessage.durationMs);
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const speechBubbleService = new SpeechBubbleService();
