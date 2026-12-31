import {
  removeOrphans,
  type SweepBucket,
  type SweptObject,
  scanOrphans,
  uuidPattern,
} from "../../core/shared/orphan-sweep";
import { folderOf } from "../attachments/public";
import type { DocumentsMongo } from "./documents.mongo";
import { documentPlace, kindName } from "./documents.store";

// The orphan sweep of the documents' files: an upload no template took, a
// publication or a signature whose transaction failed after storing its file.
// The script is src/scripts/documents-sweep.ts.

// The documents' own keys, the organisation id captured: anything else in the
// bucket is never touched.
const ownKey = new RegExp(
  `^${folderOf("([0-9a-f]{24})")}/${kindName}/${uuidPattern}$`,
);

// The media keys each organisation's records hold, by organisation id.
export type HeldDocuments = () => Promise<
  ReadonlyMap<string, readonly string[]>
>;

// Every key a record of the organisation holds, archived templates' included.
// A new field that holds a file is added here and in documents.kinds.ts.
export async function documentHolderKeys(
  mongo: DocumentsMongo,
): Promise<string[]> {
  const templates = await mongo.db.documentTemplates.findMany({});
  const versions = await mongo.db.documentTemplateVersions.findMany({});
  const sendings = await mongo.db.documentSendings.findMany({});
  return [
    ...templates.map((template) => template.sourceKey),
    ...versions.flatMap((version) => [version.sourceKey, version.fillableKey]),
    ...sendings.flatMap((sending) => sending.signedFileKey ?? []),
  ];
}

const objectsHeld = async (held: HeldDocuments) =>
  new Map(
    [...(await held())].map(([id, keys]) => [
      id,
      new Set(keys.map((key) => documentPlace(id)(key))),
    ]),
  );

export function findDocumentOrphans(
  bucket: SweepBucket,
  held: HeldDocuments,
  now = new Date(),
) {
  return scanOrphans(bucket, ownKey, () => objectsHeld(held), now);
}

// Reads the holders once more right before deleting: an old upload may have
// been taken by a template since it was found. One whose organisation is no
// longer read (suspended meanwhile) stays too.
export async function removeDocumentOrphans(
  bucket: SweepBucket,
  orphans: readonly SweptObject[],
  held: HeldDocuments,
) {
  const known = await objectsHeld(held);
  const free = orphans.filter(({ key }) => {
    const keys = known.get(ownKey.exec(key)?.[1] ?? "");
    return keys !== undefined && !keys.has(key);
  });
  const result = await removeOrphans(bucket, free);
  return { ...result, kept: orphans.length - free.length };
}
