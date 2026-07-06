import type { SpeechBubbleMessage } from '../services/speechBubbleService';

type SpeechBubbleProps = {
  message?: SpeechBubbleMessage;
};

export function SpeechBubble({ message }: SpeechBubbleProps) {
  if (!message) {
    return null;
  }

  const text = message.text.trim();
  const variant = text === 'Time to Focus' ? 'focus-prompt' : undefined;

  return (
    <div className="speech-bubble" data-variant={variant} aria-live="polite">
      {text}
    </div>
  );
}
