import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

/** Keep an exact recovery copy before replacing unreadable preferences. */
export function createPreferenceDeserializer(directory: string): (source: string) => Record<string, unknown> {
  let lastRecoveredSource: string | undefined;
  return (source) => {
    try {
      const value = JSON.parse(source) as Record<string, unknown>;
      lastRecoveredSource = undefined;
      return value;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      if (source !== lastRecoveredSource) {
        const backup = path.join(directory, `billu-preferences.corrupt-${Date.now()}-${randomUUID()}.json`);
        writeFileSync(backup, source, { flag: 'wx', mode: 0o600 });
        lastRecoveredSource = source;
      }
      return {};
    }
  };
}
