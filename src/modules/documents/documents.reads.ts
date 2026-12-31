import { idOrInvalid } from "../../core/shared/ids";
import {
  fileTooLarge,
  MAX_BYTES,
  pdfRefusal,
  sendingNotFound,
  templateArchived,
  templateNotFound,
  templateNotPublished,
  templateStale,
} from "./documents.errors";
import type { DocumentsMongo } from "./documents.mongo";
import { inspectPdf, PdfRefused, writeFillable } from "./documents.pdf";
import { readFile } from "./documents.store";
import type { DocumentTemplateDocument } from "./models";

export async function storedTemplate(
  mongo: DocumentsMongo,
  id: string,
): Promise<DocumentTemplateDocument> {
  const found = await mongo.db.documentTemplates.findById(idOrInvalid(id));
  if (!found) throw templateNotFound();
  return found;
}

export async function storedSending(mongo: DocumentsMongo, id: string) {
  const found = await mongo.db.documentSendings.findById(idOrInvalid(id));
  if (!found) throw sendingNotFound();
  return found;
}

// The template a document is sent from, with its published version: what is
// sent never changes afterwards.
export async function sendableTemplate(mongo: DocumentsMongo, id: string) {
  const template = await storedTemplate(mongo, id);
  if (template.archivedAt) throw templateArchived();
  const version = template.publishedVersionId
    ? await mongo.db.documentTemplateVersions.findById(
        template.publishedVersionId,
      )
    : null;
  if (!version) throw templateNotPublished();
  return { template, version };
}

// A template a write may change: not archived, and at the version the client
// read when it names one.
export async function writableTemplate(
  mongo: DocumentsMongo,
  id: string,
  version?: number | null,
) {
  const found = await storedTemplate(mongo, id);
  if (found.archivedAt) throw templateArchived();
  if (typeof version === "number" && version !== found.version) {
    throw templateStale();
  }
  return found;
}

// The port's refusals, as the API's errors.
export async function refusingPdf<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof PdfRefused) throw pdfRefusal(error.problem);
    throw error;
  }
}

// One of the organisation's uploaded files, checked again: the upload's answer
// is not what a template is made from.
export async function importedFile(organisationId: string, key: string) {
  const bytes = await readFile(organisationId, key);
  if (bytes.byteLength > MAX_BYTES) throw fileTooLarge();
  const { pageCount } = await refusingPdf(() => inspectPdf(bytes));
  return { bytes, pageCount };
}

// What a published version holds beside its fields: the source's fingerprint
// and the fillable form.
export async function frozenFiles(
  organisationId: string,
  template: DocumentTemplateDocument,
) {
  const { bytes } = await importedFile(organisationId, template.sourceKey);
  return {
    sourceSha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
    fillable: await refusingPdf(() => writeFillable(bytes, template.fields)),
  };
}
