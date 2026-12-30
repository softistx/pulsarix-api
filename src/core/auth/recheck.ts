// At most one re-read per key every `delayMs`, kept in this process. An entry is
// dropped once its delay has passed, and the oldest beyond `maxEntries` (that
// key is only read again sooner).
export function recheckGate({
  delayMs,
  maxEntries = 5_000,
  now = Date.now,
}: {
  delayMs: number;
  maxEntries?: number;
  now?: () => number;
}) {
  // Oldest first: a key is only set again once removed.
  const readAt = new Map<string, number>();
  return {
    // True when `key` may be read now, which is then recorded.
    due(key: string) {
      const at = now();
      const last = readAt.get(key);
      if (last !== undefined && at - last < delayMs) return false;
      readAt.delete(key);
      readAt.set(key, at);
      for (const [oldest, then] of readAt) {
        if (readAt.size <= maxEntries && at - then < delayMs) break;
        readAt.delete(oldest);
      }
      return true;
    },
    get size() {
      return readAt.size;
    },
  };
}
