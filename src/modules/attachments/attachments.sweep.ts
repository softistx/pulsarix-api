import {
  type SweepBucket,
  scanOrphans,
  uuidPattern,
} from "../../core/shared/orphan-sweep";
import { kindName, previewSize } from "./attachments.kinds";
import { folderOf, objectKeys } from "./attachments.store";

// The orphan sweep: the attachment objects of the bucket that no record names
// (a purge that failed, an upload whose record was never written). The script
// is src/scripts/attachments-sweep.ts.

export {
  removeOrphans,
  type Sweep,
  type SweepBucket,
  type SweptObject,
  sweepMinAgeMs,
} from "../../core/shared/orphan-sweep";

// The attachments' own keys, an original or its preview, the organisation id
// captured. The bucket holds other modules' files too (intake's
// `report-files`): anything else is counted and never touched.
const ownKey = new RegExp(
  `^${folderOf("([0-9a-f]{24})")}/${kindName}/${uuidPattern}(?:/${previewSize}\\.webp)?$`,
);

export type FileKeys = Parameters<typeof objectKeys>[1];

// `records` answers every registered organisation's files (see scanOrphans).
export function findOrphans(
  bucket: SweepBucket,
  records: () => Promise<ReadonlyMap<string, readonly FileKeys[]>>,
  now = new Date(),
) {
  const named = async () =>
    new Map(
      [...(await records())].map(([id, files]) => [
        id,
        files.flatMap((file) => objectKeys(id, file)),
      ]),
    );
  return scanOrphans(bucket, ownKey, named, now);
}
