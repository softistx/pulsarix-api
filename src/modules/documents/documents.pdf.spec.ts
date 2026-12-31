import { describe, expect, test } from "bun:test";
import {
  PDFDict,
  PDFDocument,
  type PDFField,
  PDFName,
  PDFString,
  PDFTextField,
} from "pdf-lib";
import {
  damagedPdf,
  encryptedPdf,
  formPdf,
  type PageShape,
  pagesPdf,
  plainPdf,
  signedPdf,
} from "../../../test/documents";
import type { DocumentField, FieldKind } from "./documents.model";
import { inspectPdf, type PdfProblem, writeFillable } from "./documents.pdf";

const field = (
  kind: FieldKind,
  changes: Partial<DocumentField> = {},
): DocumentField => ({
  id: kind,
  kind,
  label: kind,
  required: false,
  options: [],
  page: 0,
  x: 0.1,
  y: 0.2,
  width: 0.3,
  height: 0.1,
  ...changes,
});

const kinds: FieldKind[] = [
  "text",
  "long_text",
  "date",
  "checkbox",
  "choice",
  "signature",
];

const everyKind = kinds.map((kind) =>
  field(kind, kind === "choice" ? { options: ["Marié", "Célibataire"] } : {}),
);

async function written(fields: readonly DocumentField[], page: PageShape = {}) {
  const bytes = await writeFillable(await plainPdf([page]), fields);
  return PDFDocument.load(bytes);
}

const widgetOf = (found: PDFField) => {
  const [widget] = found.acroField.getWidgets();
  if (!widget) throw new Error(`no widget for ${found.getName()}`);
  return widget;
};

// Rounded: the fractions are multiplied in floating point.
const rounded = (rect: Record<string, number>) =>
  Object.fromEntries(
    Object.entries(rect).map(([key, value]) => [
      key,
      Math.round(value * 1000) / 1000,
    ]),
  );

const problemOf = async (bytes: Uint8Array): Promise<PdfProblem | null> =>
  inspectPdf(bytes).then(
    () => null,
    (error: { problem: PdfProblem }) => error.problem,
  );

describe("inspectPdf", () => {
  test("counts the pages, up to fifty", async () => {
    expect(await inspectPdf(await pagesPdf(3))).toEqual({ pageCount: 3 });
    expect(await inspectPdf(await pagesPdf(50))).toEqual({ pageCount: 50 });
  });

  test("names why a file is refused", async () => {
    expect(await problemOf(await pagesPdf(51))).toBe("too-many-pages");
    expect(await problemOf(encryptedPdf())).toBe("encrypted");
    expect(await problemOf(await signedPdf())).toBe("signed");
    expect(await problemOf(damagedPdf())).toBe("unreadable");
    expect(await problemOf(new Uint8Array())).toBe("unreadable");
  });
});

describe("writeFillable", () => {
  // A 200 x 400 page shown through a 100 x 200 crop box at (20, 40). The
  // field is at 10 % from the left and 20 % from the top of what is shown,
  // 30 % wide and 10 % high.
  const crop = { x: 20, y: 40, width: 100, height: 200 };
  const cases = [
    { rotate: 0, rect: { x: 30, y: 180, width: 30, height: 20 } },
    { rotate: 90, rect: { x: 40, y: 60, width: 10, height: 60 } },
    { rotate: 180, rect: { x: 80, y: 80, width: 30, height: 20 } },
    { rotate: 270, rect: { x: 90, y: 160, width: 10, height: 60 } },
  ] as const;

  for (const { rotate, rect } of cases) {
    test(`places every widget on a page turned ${rotate}`, async () => {
      const document = await written(everyKind, { rotate, crop });
      const fields = document.getForm().getFields();
      expect(fields.map((found) => found.getName())).toEqual(kinds);
      for (const found of fields) {
        const widget = widgetOf(found);
        expect([found.getName(), rounded(widget.getRectangle())]).toEqual([
          found.getName(),
          rect,
        ]);
        expect(widget.getAppearanceCharacteristics()?.getRotation() ?? 0).toBe(
          rotate,
        );
      }
    });
  }

  test("places a field on the page it names", async () => {
    const source = await plainPdf([{}, {}]);
    const bytes = await writeFillable(source, [field("text", { page: 1 })]);
    const document = await PDFDocument.load(bytes);
    const widget = widgetOf(document.getForm().getTextField("text"));
    const onPage = document.getPage(1).node.Annots();
    expect(onPage?.size()).toBe(1);
    expect(document.getPage(0).node.Annots()?.size() ?? 0).toBe(0);
    expect(rounded(widget.getRectangle())).toEqual({
      x: 20,
      y: 280,
      width: 60,
      height: 40,
    });
  });

  test("describes each field as its kind", async () => {
    const document = await written(
      everyKind.map((each) => ({
        ...each,
        label: `Prénom ${each.kind}`,
        required: true,
      })),
    );
    const form = document.getForm();
    expect(form.getTextField("long_text").isMultiline()).toBe(true);
    expect(form.getTextField("text").isMultiline()).toBe(false);
    expect(form.getDropdown("choice").getOptions()).toEqual([
      "Marié",
      "Célibataire",
    ]);
    for (const found of form.getFields()) {
      const label = found.acroField.dict.lookup(PDFName.of("TU"));
      expect((label as PDFString).decodeText()).toBe(
        `Prénom ${found.getName()}`,
      );
      expect(found.isRequired()).toBe(true);
    }
    const format = form
      .getTextField("date")
      .acroField.dict.lookup(PDFName.of("AA"), PDFDict)
      .lookup(PDFName.of("F"), PDFDict)
      .lookup(PDFName.of("JS"), PDFString);
    expect(format.decodeText()).toBe('AFDate_FormatEx("dd/mm/yyyy");');
    const signature = form.getSignature("signature");
    expect(signature.acroField.dict.has(PDFName.of("V"))).toBe(false);
  });

  test("embeds a font that draws accents", async () => {
    const bytes = await writeFillable(await plainPdf(), [field("text")]);
    const document = await PDFDocument.load(bytes);
    const fonts = document.context
      .enumerateIndirectObjects()
      .flatMap(([, object]) =>
        object instanceof PDFDict && object.has(PDFName.of("BaseFont"))
          ? [String(object.get(PDFName.of("BaseFont")))]
          : [],
      );
    expect(fonts.some((name) => name.includes("NotoSans"))).toBe(true);
    const text = document.getForm().getTextField("text");
    expect(text).toBeInstanceOf(PDFTextField);
  });

  test("flattens the form the source already had", async () => {
    const bytes = await writeFillable(await formPdf(), [field("signature")]);
    const document = await PDFDocument.load(bytes);
    const names = document
      .getForm()
      .getFields()
      .map((found) => found.getName());
    expect(names).toEqual(["signature"]);
  });
});
