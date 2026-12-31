// The AcroForm widget of each kind of field, as material's `PdfFormFiller`
// reads them. Used by documents.pdf.ts alone.
import {
  degrees,
  PDFArray,
  type PDFDocument,
  type PDFField,
  type PDFFont,
  PDFHexString,
  PDFName,
  type PDFPage,
  PDFString,
  type PDFTextField,
} from "pdf-lib";
import {
  type Area,
  pdfRect,
  quarterTurn,
  shownBox,
  widgetPlacement,
} from "./documents.geometry";
import type { DocumentField } from "./models";

// The pattern a date is written in, which the filler reads from the field.
const DATE_FORMAT = 'AFDate_FormatEx("dd/mm/yyyy");';

interface Placement {
  page: PDFPage;
  rect: Area;
  turn: ReturnType<typeof quarterTurn>;
}

export function placementOf(
  document: PDFDocument,
  field: DocumentField,
): Placement {
  const page = document.getPage(field.page);
  const box = shownBox(page.getMediaBox(), page.getCropBox());
  const turn = quarterTurn(page.getRotation().angle);
  return { page, turn, rect: pdfRect(box, turn, field) };
}

type WidgetOptions = NonNullable<Parameters<PDFTextField["addToPage"]>[1]>;

// The two colours are given as absent on purpose: pdf-lib paints a white box
// with a black border when a key is missing, and nothing when it is there
// without a value.
const widgetOptions = ({ rect, turn }: Placement, embedded: PDFFont) =>
  ({
    ...widgetPlacement(rect, turn),
    rotate: degrees(turn),
    borderWidth: 0,
    backgroundColor: undefined,
    borderColor: undefined,
    font: embedded,
  }) as unknown as WidgetOptions;

function described(created: PDFField, field: DocumentField) {
  created.acroField.dict.set(
    PDFName.of("TU"),
    PDFHexString.fromText(field.label),
  );
  if (field.required) created.enableRequired();
}

function addText(
  document: PDFDocument,
  field: DocumentField,
  embedded: PDFFont,
) {
  const at = placementOf(document, field);
  const created = document.getForm().createTextField(field.id);
  if (field.kind === "long_text") created.enableMultiline();
  created.addToPage(at.page, widgetOptions(at, embedded));
  if (field.kind === "date") {
    const action = { S: "JavaScript", JS: PDFString.of(DATE_FORMAT) };
    created.acroField.dict.set(
      PDFName.of("AA"),
      document.context.obj({ F: action, K: action }),
    );
  }
  described(created, field);
}

function addCheckbox(
  document: PDFDocument,
  field: DocumentField,
  embedded: PDFFont,
) {
  const at = placementOf(document, field);
  const created = document.getForm().createCheckBox(field.id);
  created.addToPage(at.page, widgetOptions(at, embedded));
  described(created, field);
}

function addChoice(
  document: PDFDocument,
  field: DocumentField,
  embedded: PDFFont,
) {
  const at = placementOf(document, field);
  const created = document.getForm().createDropdown(field.id);
  created.setOptions([...field.options]);
  created.addToPage(at.page, widgetOptions(at, embedded));
  described(created, field);
}

// pdf-lib creates no signature field: an unsigned one is its dictionary.
function addSignature(document: PDFDocument, field: DocumentField) {
  const { page, rect, turn } = placementOf(document, field);
  const { context } = document;
  const widget = context.obj({
    Type: "Annot",
    Subtype: "Widget",
    FT: "Sig",
    Rect: [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height],
    MK: { R: turn },
    // Printed.
    F: 4,
    Ff: field.required ? 2 : 0,
    P: page.ref,
  });
  widget.set(PDFName.of("T"), PDFHexString.fromText(field.id));
  widget.set(PDFName.of("TU"), PDFHexString.fromText(field.label));
  const ref = context.register(widget);
  const annotations = page.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
  if (annotations) annotations.push(ref);
  else page.node.set(PDFName.of("Annots"), context.obj([ref]));
  document.getForm().acroForm.addField(ref);
}

const adders = {
  text: addText,
  long_text: addText,
  date: addText,
  checkbox: addCheckbox,
  choice: addChoice,
  signature: addSignature,
};

export function addField(
  document: PDFDocument,
  field: DocumentField,
  embedded: PDFFont,
) {
  adders[field.kind](document, field, embedded);
}
