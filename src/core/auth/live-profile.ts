import { type LiveProfile, liveProfileOf } from "./profile";

// The Clavix profile of an account, read live through the machine client and
// kept at most PROFILE_TTL_MS per `sub` in this process: the app keeps no copy
// of the user's identity. A Clavix webhook only calls `forgetProfile`; another
// instance catches up when its entry expires (5 minutes at most).
export const PROFILE_TTL_MS = 5 * 60_000;
const MAX_ENTRIES = 5_000;

type Remote = Parameters<typeof liveProfileOf>[0];

// The machine client's read: null when Clavix does not know the `sub`.
export type ProfileSource = (query: { id: string }) => Promise<Remote | null>;

export interface LiveProfiles {
  // The profile of one account; null when Clavix does not know it or cannot
  // be reached (a failure is never cached, the next read tries again).
  profile(sub: string): Promise<LiveProfile | null>;
  // Several at once, each read at most once (a request's members list).
  profiles(subs: readonly string[]): Promise<Map<string, LiveProfile>>;
  // Drops the entry: the next read goes to Clavix (a webhook calls this).
  forgetProfile(sub: string): void;
}

export function liveProfiles(
  source: () => ProfileSource,
  { ttlMs = PROFILE_TTL_MS, now = Date.now } = {},
): LiveProfiles {
  const entries = new Map<
    string,
    { at: number; value: Promise<LiveProfile | null> }
  >();

  const profile = (sub: string): Promise<LiveProfile | null> => {
    const hit = entries.get(sub);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const value = (async () => {
      try {
        // After the entry is set, so a source that throws at once is dropped
        // below and never cached.
        await Promise.resolve();
        const remote = await source()({ id: sub });
        return remote ? liveProfileOf(remote) : null;
      } catch (error) {
        entries.delete(sub);
        console.warn("clavix profile unavailable", { sub }, error);
        return null;
      }
    })();
    entries.delete(sub);
    entries.set(sub, { at: now(), value });
    if (entries.size > MAX_ENTRIES) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    return value;
  };

  return {
    profile,
    async profiles(subs) {
      const found = new Map<string, LiveProfile>();
      await Promise.all(
        [...new Set(subs)].map(async (sub) => {
          const value = await profile(sub);
          if (value) found.set(sub, value);
        }),
      );
      return found;
    },
    forgetProfile: (sub) => {
      entries.delete(sub);
    },
  };
}
