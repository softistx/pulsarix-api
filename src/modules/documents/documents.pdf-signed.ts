// The signed file: the fillable form filled, the signature drawn, the fields
// flattened into the pages, then the evidence page. Used through the PDF port.
import fontkit from "@pdf-lib/fontkit";
import {
  degrees,
  layoutMultilineText,
  PDFDocument,
  type PDFFont,
  type PDFImage,
  PDFSignature,
  TextAlignment,
} from "pdf-lib";
import { widgetPlacement } from "./documents.geometry";
import { appendEvidence, type EvidenceContent } from "./documents.pdf-evidence";
import { placementOf } from "./documents.pdf-fields";
import { drawable, fontBytes } from "./documents.pdf-font";
import type { DocumentField } from "./models";

const MAX_SIZE = 12;
const MIN_SIZE = 4;

// Text too long for its box even in the smallest size: drawn, it would be cut.
export class TextDoesNotFit extends Error {
  constructor(readonly fieldIds: readonly string[]) {
    super("Text does not fit its field");
    this.name = "TextDoesNotFit";
  }
}

export interface SignedInput {
  fillable: Uint8Array;
  fields: readonly DocumentField[];
  // By field id, checked: a date as YYYY-MM-DD, a box as "true" or "false".
  values: ReadonlyMap<string, string>;
  // A PNG.
  signature: Uint8Array;
  // Told the SHA-256 of the filled pages, which the evidence page prints.
  evidence: (filledSha256: string) => EvidenceContent;
}

const sha256 = (bytes: Uint8Array) =>
  new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

export async function pictureReadable(bytes: Uint8Array) {
  try {
    await (await PDFDocument.create()).embedPng(bytes);
    return true;
  } catch {
    return false;
  }
}

async function open(bytes: Uint8Array) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  document.registerFontkit(fontkit);
  const font = await document.embedFont(await fontBytes(), { subset: true });
  return { document, font };
}

// The largest size up to 12 points at which the whole text shows in its box,
// or null when even the smallest does not.
function fittingSize(
  text: string,
  field: DocumentField,
  document: PDFDocument,
  font: PDFFont,
) {
  const { rect, turn } = placementOf(document, field);
  const shownAs = widgetPlacement(rect, turn);
  const width = shownAs.width - 2;
  const height = shownAs.height - 2;
  for (let size = MAX_SIZE; size >= MIN_SIZE; size -= 0.5) {
    if (field.kind !== "long_text") {
      const tall = font.heightAtSize(size, { descender: false }) > height;
      if (tall && size > MIN_SIZE) continue;
      if (font.widthOfTextAtSize(text, size) <= width) return size;
      continue;
    }
    const { lines, lineHeight } = layoutMultilineText(text, {
      alignment: TextAlignment.Left,
      fontSize: size,
      font,
      bounds: { x: 1, y: 1, width, height },
    });
    const tall = lines.length > 1 && lines.length * lineHeight > height;
    if (!tall && lines.every((line) => line.width <= width)) return size;
  }
  return null;
}

const written = (field: DocumentField, value: string) =>
  field.kind === "date" ? value.split("-").reverse().join("/") : value;

// Every value in its field. The size the fillable form holds was computed for
// an empty field, so it is chosen again here.
function fill(document: PDFDocument, font: PDFFont, input: SignedInput) {
  const form = document.getForm();
  const cut: string[] = [];
  for (const field of input.fields) {
    const value = input.values.get(field.id);
    if (value === undefined) continue;
    if (field.kind === "checkbox") {
      const box = form.getCheckBox(field.id);
      if (value === "true") box.check();
      else box.uncheck();
      continue;
    }
    const text = written(field, value);
    const size = fittingSize(text, field, document, font);
    if (field.kind === "choice") {
      const list = form.getDropdown(field.id);
      list.select(text);
      list.setFontSize(size ?? MIN_SIZE);
      continue;
    }
    if (size === null) cut.push(field.id);
    const box = form.getTextField(field.id);
    box.setText(text);
    box.setFontSize(size ?? MIN_SIZE);
  }
  if (cut.length > 0) throw new TextDoesNotFit(cut);
  form.updateFieldAppearances(font);
}

// An empty signature field has no appearance, which pdf-lib's own removal and
// flattening need: it is taken off its page by hand.
function detachSignatures(document: PDFDocument) {
  const form = document.getForm();
  for (const field of form.getFields()) {
    if (!(field instanceof PDFSignature)) continue;
    for (const page of document.getPages()) page.node.removeAnnot(field.ref);
    form.acroForm.removeField(field.acroField);
    document.context.delete(field.ref);
  }
}

// The picture inside the field's box, centred, its proportions kept, upright as
// the page is read.
function stamp(document: PDFDocument, field: DocumentField, picture: PDFImage) {
  const { page, rect, turn } = placementOf(document, field);
  const sideways = turn === 90 || turn === 270;
  const box = widgetPlacement(rect, turn);
  const scale = Math.min(
    box.width / picture.width,
    box.height / picture.height,
  );
  const drawn = {
    width: picture.width * scale,
    height: picture.height * scale,
  };
  const width = sideways ? drawn.height : drawn.width;
  const height = sideways ? drawn.width : drawn.height;
  const inner = {
    x: rect.x + (rect.width - width) / 2,
    y: rect.y + (rect.height - height) / 2,
    width,
    height,
  };
  page.drawImage(picture, {
    ...widgetPlacement(inner, turn),
    rotate: degrees(turn),
  });
}

async function filledPages(input: SignedInput) {
  const { document, font } = await open(input.fillable);
  fill(document, font, input);
  detachSignatures(document);
  document.getForm().flatten({ updateFieldAppearances: false });
  const picture = await document.embedPng(input.signature);
  for (const field of input.fields) {
    if (field.kind === "signature") stamp(document, field, picture);
  }
  return document.save({ updateFieldAppearances: false });
}

export async function writeSigned(input: SignedInput) {
  const filled = await filledPages(input);
  const filledSha256 = sha256(filled);
  const { document, font } = await open(filled);
  const content = input.evidence(filledSha256);
  appendEvidence(document, font, content, await drawable());
  const bytes = await document.save({ updateFieldAppearances: false });
  return { bytes, filledSha256, sha256: sha256(bytes) };
}
