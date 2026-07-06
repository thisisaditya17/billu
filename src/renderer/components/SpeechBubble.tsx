import type { SpeechBubbleMessage } from '../services/speechBubbleService';

type SpeechBubbleProps = {
  message?: SpeechBubbleMessage;
};

export function SpeechBubble({ message }: SpeechBubbleProps) {
  if (!message) {
    return null;
  }

  return (
    <div className="speech-bubble" aria-live="polite">
      {message.text}
    </div>
  );
}
