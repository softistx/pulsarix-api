import { isMediaKey, mediaPlace, newMediaKey } from "@softistx/alxia-media";
import { folderOf, type Media, mediaUnavailable } from "../attachments/public";
import { fileNotFound } from "./documents.errors";

// The documents' files, in the one private bucket:
// `organisations/<id>/documents/<key>`, keys as @softistx/alxia-media makes
// them, so that its GET route serves them.
export const kindName = "documents";

export const documentPlace = (organisationId: string) =>
  mediaPlace(kindName, folderOf(organisationId));

// Bound by `createApp`, as the attachments' store is.
let current: Media | undefined;
export const useDocumentStore = (media: Media | undefined) => {
  if (media) current = media;
};

function bucket() {
  if (!current) throw mediaUnavailable();
  return current.bucket;
}

// The bytes of one of the organisation's documents;
// `documents.errors.file-not-found` when the key names none.
export async function readFile(
  organisationId: string,
  key: string,
): Promise<Uint8Array> {
  if (!isMediaKey(key)) throw fileNotFound();
  const files = bucket();
  const at = documentPlace(organisationId)(key);
  if (!(await files.exists({ key: at }))) throw fileNotFound();
  const opened = await files.open({ key: at });
  if (!opened) throw fileNotFound();
  return new Uint8Array(await new Response(opened.stream).arrayBuffer());
}

// Stores a PDF the server wrote, under a new key.
export async function writeFile(
  organisationId: string,
  bytes: Uint8Array,
): Promise<string> {
  const key = newMediaKey();
  await bucket().put({ key: documentPlace(organisationId)(key) }, bytes, {
    type: "application/pdf",
  });
  return key;
}

export async function removeFile(organisationId: string, key: string) {
  await bucket().delete({ key: documentPlace(organisationId)(key) });
}
