import type { BoundBucket } from "@softistx/s3";

// What the orphan sweeps share: the objects of the one bucket that no record
// names. Each sweep says which keys are its own and which are named; nothing
// else is ever removed.

// A file is written before what holds it: a younger one is left alone.
export const sweepMinAgeMs = 24 * 60 * 60 * 1000;

export const uuidPattern =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const BATCH = 20;

export type SweepBucket = Pick<BoundBucket<{ key: string }>, "list" | "delete">;
export interface SweptObject {
  key: string;
  bytes: number;
}
export interface Sweep {
  orphans: SweptObject[];
  // Keys of an organisation the registry lacks: reported, never removed (a
  // bucket shared with another environment would look like this).
  strangers: SweptObject[];
  young: number;
  unknown: number;
}
// The object keys the records name, by organisation id.
export type NamedKeys = ReadonlyMap<string, Iterable<string>>;

// Lists the bucket first and reads the records after, so a file recorded in
// between is found. `ownKey` matches the sweep's own keys, the organisation id
// captured. `records` answers every registered organisation, those with no
// file included, and throws if one cannot be read: an organisation left out
// would have its objects taken for a stranger's.
export async function scanOrphans(
  bucket: SweepBucket,
  ownKey: RegExp,
  records: () => Promise<NamedKeys>,
  now = new Date(),
): Promise<Sweep> {
  const sweep: Sweep = { orphans: [], strangers: [], young: 0, unknown: 0 };
  const listed: (SweptObject & { organisationId: string })[] = [];
  let cursor: string | null = null;
  do {
    const page = await bucket.list({ prefix: "", cursor });
    for (const item of page.items) {
      const organisationId = ownKey.exec(item.key)?.[1];
      // An object with no readable date counts as young.
      const age = now.getTime() - new Date(item.lastModified ?? "").getTime();
      if (!organisationId) sweep.unknown += 1;
      else if (!(age >= sweepMinAgeMs)) sweep.young += 1;
      else {
        listed.push({
          key: item.key,
          bytes: item.size ?? 0,
          organisationId,
        });
      }
    }
    cursor = page.nextCursor;
  } while (cursor !== null);

  const known = await records();
  const named = new Set([...known.values()].flatMap((keys) => [...keys]));
  for (const { organisationId, ...object } of listed) {
    if (!known.has(organisationId)) sweep.strangers.push(object);
    else if (!named.has(object.key)) sweep.orphans.push(object);
  }
  return sweep;
}

// Removes `objects`, each failure counted instead of thrown: a later run finds
// what is left.
export async function removeOrphans(
  bucket: SweepBucket,
  objects: readonly SweptObject[],
) {
  let removed = 0;
  for (let at = 0; at < objects.length; at += BATCH) {
    const results = await Promise.allSettled(
      objects.slice(at, at + BATCH).map(({ key }) => bucket.delete({ key })),
    );
    removed += results.filter((result) => result.status === "fulfilled").length;
  }
  return { removed, failed: objects.length - removed };
}
