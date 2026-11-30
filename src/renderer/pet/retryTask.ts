type RetryClock = {
  schedule: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  cancel: (id: ReturnType<typeof setTimeout>) => void;
};

const clock: RetryClock = { schedule: (callback, delay) => setTimeout(callback, delay), cancel: (id) => clearTimeout(id) };

/** Retry unavailable startup data or assets without polling once they have recovered. */
export function startRetryingTask<Value>(load: () => Promise<Value>, apply: (value: Value) => boolean,
  timer: RetryClock = clock): () => void {
  let cancelled = false;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  const attempt = async () => {
    try {
      const value = await load();
      if (cancelled || apply(value)) return;
    } catch { /* The next attempt can recover a temporary IPC or asset failure. */ }
    if (!cancelled) {
      const delay = Math.min(30_000, 1000 * 2 ** Math.min(failures++, 5));
      pending = timer.schedule(() => { pending = undefined; void attempt(); }, delay);
    }
  };
  void attempt();
  return () => { cancelled = true; if (pending !== undefined) timer.cancel(pending); };
}
