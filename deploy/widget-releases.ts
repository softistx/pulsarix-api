/**
 * The widget's releases and its smoke test (`deploy.ts --widget`,
 * `--widget-rollback`). Each widget deploy snapshots its build in a releases
 * directory beside `dist` (`<widget checkout>/releases/<id>`), keeps the last
 * RELEASE_KEEP, and a rollback copies one back into `dist` in place (never
 * recreating `dist`, so the UI container's bind mount stays valid).
 *
 * Everything here is pure or takes its file system and fetch as arguments;
 * deploy.ts does the real file and network work. Pinned by
 * widget-releases.spec.ts.
 */

import { join } from "node:path";

/** How many releases stay on disk, the live one included. */
export const RELEASE_KEEP = 5;

/** The releases directory, beside `dist` (in the widget checkout). */
export function releasesDir(root: string): string {
  return join(root, "releases");
}

/**
 * A release id sorts by time: `20261212T101500Z-2n3kf1ay` (UTC timestamp, then
 * the hash of the widget bundle, `widget.<hash>.js`, or `nohash`).
 */
export function releaseId(now: Date, widget: string | undefined): string {
  const stamp = now
    .toISOString()
    .replace(/\.\d+Z$/, "Z")
    .replace(/[-:]/g, "");
  const hash = widget?.match(/^widget\.([^.]+)\.js$/)?.[1] ?? "nohash";
  return `${stamp}-${hash}`;
}

/** A directory name that is a release id (anything else in the folder is left alone). */
export function isReleaseId(name: string): boolean {
  return /^\d{8}T\d{6}Z-[A-Za-z0-9_]+$/.test(name);
}

export type Release = { id: string; widget: string | undefined };

/** Release ids oldest first. */
function byTime(releases: Release[]): Release[] {
  return [...releases].sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Which releases go: everything past the newest `keep`, except `protect`
 * (the live one, even when it is old, as after a rollback).
 */
export function planRetention(input: {
  ids: string[];
  keep?: number;
  protect?: string[];
}): { keep: string[]; remove: string[] } {
  const limit = input.keep ?? RELEASE_KEEP;
  const protect = new Set(input.protect ?? []);
  const sorted = input.ids.filter(isReleaseId).sort();
  const newest = new Set(sorted.slice(Math.max(0, sorted.length - limit)));
  const remove = sorted.filter((id) => !newest.has(id) && !protect.has(id));
  return { keep: sorted.filter((id) => !remove.includes(id)), remove };
}

/** The slice of node:fs/promises the retention needs, injected. */
export type ReleaseFs = {
  /** Names in a directory; empty when it is missing. */
  list(dir: string): Promise<string[]>;
  remove(path: string): Promise<void>;
};

/** Deletes the releases past retention; returns the ids removed. */
export async function pruneReleases(
  fs: ReleaseFs,
  dir: string,
  protect: string[] = [],
  keep: number = RELEASE_KEEP,
): Promise<string[]> {
  const { remove } = planRetention({
    ids: await fs.list(dir),
    keep,
    protect,
  });
  for (const id of remove) await fs.remove(join(dir, id));
  return remove;
}

export type RollbackTarget =
  | { ok: true; id: string }
  | { ok: false; reason: string };

/**
 * The release a rollback restores. Named: the exact id, or a unique id
 * suffix (the bundle hash). Unnamed: the newest release older than the live
 * one that is a different build; the live one is the newest release whose
 * bundle is the one `dist/manifest.json` names (when none matches, e.g. a
 * failed deploy was just dropped, the newest different build).
 */
export function pickRollbackTarget(input: {
  releases: Release[];
  live: string | undefined;
  named?: string | undefined;
}): RollbackTarget {
  const releases = byTime(input.releases);
  if (releases.length === 0)
    return { ok: false, reason: "no release is kept: nothing to roll back to" };
  if (input.named !== undefined) {
    const name = input.named;
    const exact = releases.filter((r) => r.id === name);
    const found =
      exact.length > 0
        ? exact
        : releases.filter((r) => r.id.endsWith(`-${name}`));
    if (found.length === 0)
      return {
        ok: false,
        reason: `no release ${name}; kept: ${releases.map((r) => r.id).join(", ")}`,
      };
    if (found.length > 1)
      return {
        ok: false,
        reason: `${name} matches several releases (${found.map((r) => r.id).join(", ")}): name one in full`,
      };
    return { ok: true, id: (found[0] as Release).id };
  }
  let liveIndex = -1;
  releases.forEach((r, i) => {
    if (input.live !== undefined && r.widget === input.live) liveIndex = i;
  });
  const older = liveIndex === -1 ? releases : releases.slice(0, liveIndex);
  const target = [...older].reverse().find((r) => r.widget !== input.live);
  if (!target)
    return {
      ok: false,
      reason:
        "no older release than the live one is kept: name one with --widget-rollback <release>",
    };
  return { ok: true, id: target.id };
}

/** What the smoke test saw for one URL. */
export type SmokeResponse = {
  status: number;
  contentType: string;
  body: string;
};
export type SmokeFetch = (url: string) => Promise<SmokeResponse>;

/** The marker the loader must carry: the one global it defines. */
export const CONTRACT_MARKER = "PulsarixWidget";
/** A real bundle is far bigger; an empty or error page is not. */
const MIN_BUNDLE_BYTES = 1000;

/** The bundle name a loader imports (`widget.<hash>.js`), or undefined. */
export function bundleOf(loader: string): string | undefined {
  return loader.match(/["'](widget\.[A-Za-z0-9_-]+\.js)["']/)?.[1];
}

const isJs = (type: string) => /javascript|ecmascript/i.test(type);

export type SmokeVerdict =
  | { ok: true; bundle: string }
  | { ok: false; reason: string };

/** The decision alone: loader and bundle responses in, verdict out. */
export function decideSmoke(input: {
  loader: SmokeResponse;
  bundle?: SmokeResponse | undefined;
  bundleName?: string | undefined;
}): SmokeVerdict {
  const { loader, bundle, bundleName } = input;
  if (loader.status !== 200)
    return {
      ok: false,
      reason: `loader.js answered ${loader.status}, not 200`,
    };
  if (!isJs(loader.contentType))
    return {
      ok: false,
      reason: `loader.js content type is "${loader.contentType}", not JavaScript`,
    };
  if (!loader.body.includes(CONTRACT_MARKER))
    return {
      ok: false,
      reason: `loader.js lacks the contract marker ${CONTRACT_MARKER}`,
    };
  if (bundleName === undefined || bundle === undefined)
    return { ok: false, reason: "loader.js names no widget bundle" };
  if (bundle.status !== 200)
    return {
      ok: false,
      reason: `${bundleName} answered ${bundle.status}, not 200`,
    };
  if (!isJs(bundle.contentType))
    return {
      ok: false,
      reason: `${bundleName} content type is "${bundle.contentType}", not JavaScript`,
    };
  if (bundle.body.length < MIN_BUNDLE_BYTES)
    return {
      ok: false,
      reason: `${bundleName} is only ${bundle.body.length} bytes`,
    };
  return { ok: true, bundle: bundleName };
}

/**
 * Fetches the public loader, then the bundle it names, each with a unique
 * query so Cloudflare (which caches a 404) answers from the origin, and
 * decides. A network error is a failed verdict, never a throw.
 */
export async function smokeTest(input: {
  base: string;
  fetch: SmokeFetch;
  nonce: string;
}): Promise<SmokeVerdict> {
  const root = `${input.base.replace(/\/+$/, "")}/widget/v1`;
  const bust = `?smoke=${encodeURIComponent(input.nonce)}`;
  try {
    const loader = await input.fetch(`${root}/loader.js${bust}`);
    const bundleName = bundleOf(loader.body);
    const bundle =
      bundleName === undefined
        ? undefined
        : await input.fetch(`${root}/${bundleName}${bust}`);
    return decideSmoke({ loader, bundle, bundleName });
  } catch (error) {
    return {
      ok: false,
      reason: `request failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
