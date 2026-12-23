import { kindName, previewSize } from "./attachments.kinds";
import { folderOf, type Media, objectKeys } from "./attachments.store";

// The orphan sweep: the attachment objects of the bucket that no record names
// (a purge that failed, an upload whose record was never written). The script
// is src/scripts/attachments-sweep.ts.

// An upload writes its object before its record: a younger one is left alone.
export const sweepMinAgeMs = 24 * 60 * 60 * 1000;

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
// The attachments' own keys, an original or its preview, the organisation id
// captured. The bucket holds other modules' files too (intake's
// `report-files`): anything else is counted and never touched.
const ownKey = new RegExp(
  `^${folderOf("([0-9a-f]{24})")}/${kindName}/${uuid}(?:/${previewSize}\\.webp)?$`,
);
const BATCH = 20;

export type SweepBucket = Pick<Media["bucket"], "list" | "delete">;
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
export type FileKeys = Parameters<typeof objectKeys>[1];

// Lists the bucket first and reads the records after, so a file recorded in
// between is found. `records` answers every registered organisation, those
// with no file included, and throws if one cannot be read: an organisation
// left out would have its objects taken for a stranger's.
export async function findOrphans(
  bucket: SweepBucket,
  records: () => Promise<ReadonlyMap<string, readonly FileKeys[]>>,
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
  const named = new Set(
    [...known].flatMap(([id, files]) =>
      files.flatMap((file) => objectKeys(id, file)),
    ),
  );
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
