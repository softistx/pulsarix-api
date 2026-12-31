// The one port to the PDF library: reading what an imported file is, and
// writing the fillable form. Nothing else imports pdf-lib.
import fontkit from "@pdf-lib/fontkit";
import {
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFStream,
} from "pdf-lib";
import { detachSignatures } from "./documents.pdf-detach";
import { addField } from "./documents.pdf-fields";
import { fontBytes } from "./documents.pdf-font";
import type { DocumentField } from "./models";

export type { EvidenceContent } from "./documents.pdf-evidence";
export { drawable } from "./documents.pdf-font";
export { writeFormPdf } from "./documents.pdf-form";
export {
  pictureReadable,
  TextDoesNotFit,
  writeSigned,
} from "./documents.pdf-signed";

export const MAX_PAGES = 50;

export type PdfProblem =
  "encrypted" | "signed" | "unreadable" | "too-many-pages";

export class PdfRefused extends Error {
  constructor(readonly problem: PdfProblem) {
    super(`PDF refused: ${problem}`);
    this.name = "PdfRefused";
  }
}

// A signature that was applied (not an empty signature field) covers byte
// ranges of the file.
function isSigned(document: PDFDocument) {
  const byteRange = PDFName.of("ByteRange");
  return document.context.enumerateIndirectObjects().some(([, object]) => {
    const dict =
      object instanceof PDFStream || object instanceof PDFRawStream
        ? object.dict
        : object;
    return dict instanceof PDFDict && dict.has(byteRange);
  });
}

async function load(bytes: Uint8Array) {
  const document = await PDFDocument.load(bytes, {
    ignoreEncryption: true,
    updateMetadata: false,
    throwOnInvalidObject: true,
  }).catch(() => {
    throw new PdfRefused("unreadable");
  });
  if (document.isEncrypted) throw new PdfRefused("encrypted");
  if (isSigned(document)) throw new PdfRefused("signed");
  return document;
}

function pageCountOf(document: PDFDocument) {
  try {
    const pages = document.getPages();
    for (const page of pages) page.getCropBox();
    return pages.length;
  } catch {
    throw new PdfRefused("unreadable");
  }
}

// What an imported file is, or the reason it is refused.
export async function inspectPdf(bytes: Uint8Array) {
  const pageCount = pageCountOf(await load(bytes));
  if (pageCount === 0) throw new PdfRefused("unreadable");
  if (pageCount > MAX_PAGES) throw new PdfRefused("too-many-pages");
  return { pageCount };
}

// A form the source already had would let a signer fill what the template
// does not list: its values are drawn into the pages and its fields removed.
function flattenExisting(document: PDFDocument) {
  if (!document.catalog.has(PDFName.of("AcroForm"))) return;
  const form = document.getForm();
  detachSignatures(document);
  if (form.getFields().length > 0) form.flatten();
}

// The source with one AcroForm field per template field, named by its id.
export async function writeFillable(
  bytes: Uint8Array,
  fields: readonly DocumentField[],
) {
  const document = await load(bytes);
  try {
    flattenExisting(document);
    document.registerFontkit(fontkit);
    // Whole, not subset: whoever fills it types characters unknown here.
    const embedded = await document.embedFont(await fontBytes(), {
      subset: false,
    });
    const form = document.getForm();
    for (const field of fields) addField(document, field, embedded);
    form.updateFieldAppearances(embedded);
    form.acroForm.dict.set(
      PDFName.of("DR"),
      document.context.obj({ Font: { [embedded.name]: embedded.ref } }),
    );
    return await document.save({ updateFieldAppearances: false });
  } catch {
    throw new PdfRefused("unreadable");
  }
}
