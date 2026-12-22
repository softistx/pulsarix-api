import type { Media } from "../../attachments/public";
import { organisationFolder } from "../utils/file-objects.utils";

// Removes `keys`, each failure counted instead of thrown: the records are gone
// already, and a missed object is reported so the caller can retry (an object
// no record names is swept by the organisation prefix).
export async function removeObjects(media: Media, keys: readonly string[]) {
  const results = await Promise.allSettled(
    keys.map((key) => media.bucket.delete({ key })),
  );
  return results.filter((result) => result.status === "rejected").length;
}

// Removes every object under `organisations/<id>/` (all of the organisation's
// kinds), for the deletion of an organisation. Answers how many objects it
// removed; a failure is thrown, so the caller retries.
export async function purgeOrganisationFiles(
  media: Media,
  organisationId: string,
) {
  const prefix = `${organisationFolder(organisationId)}/`;
  let removed = 0;
  let cursor: string | null = null;
  do {
    const page = await media.bucket.list({ prefix, cursor });
    await Promise.all(
      page.items.map((item) => media.bucket.delete({ key: item.key })),
    );
    removed += page.items.length;
    cursor = page.nextCursor;
  } while (cursor !== null);
  return removed;
}
