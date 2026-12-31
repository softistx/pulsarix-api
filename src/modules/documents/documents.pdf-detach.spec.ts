import { describe, expect, test } from "bun:test";
import { PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { writeFillable } from "./documents.pdf";
import { detachSignatures } from "./documents.pdf-detach";

interface Source {
  // The signature field and its widget: one object, or the widget in `Kids`.
  shape?: "merged" | "kids" | "none";
  text?: boolean;
  // The signature grouped under a parent beside another field.
  grouped?: boolean;
}

// A form with an empty signature field, which pdf-lib cannot itself create.
async function source({ shape = "merged", text, grouped }: Source) {
  const document = await PDFDocument.create();
  const page = document.addPage([400, 400]);
  const form = document.getForm();
  if (text) {
    const old = form.createTextField("old");
    old.setText("Kept value");
    old.addToPage(page, { x: 10, y: 10, width: 80, height: 20 });
  }
  if (shape !== "none") {
    const { context } = document;
    const widget = { Type: "Annot", Subtype: "Widget", P: page.ref };
    const own = { FT: "Sig", T: PDFString.of("sig") };
    const rect = { Rect: [100, 100, 200, 150] };
    const ref = context.nextRef();
    let annot = ref;
    if (shape === "merged") {
      context.assign(ref, context.obj({ ...widget, ...own, ...rect }));
    } else {
      annot = context.register(
        context.obj({ ...widget, ...rect, Parent: ref }),
      );
      context.assign(ref, context.obj({ ...own, Kids: [annot] }));
    }
    page.node.addAnnot(annot);
    if (!grouped) form.acroForm.addField(ref);
    else {
      const parent = context.nextRef();
      const sibling = context.register(
        context.obj({ FT: "Tx", T: PDFString.of("note"), Parent: parent }),
      );
      context.lookup(ref, PDFDict).set(PDFName.of("Parent"), parent);
      context.assign(
        parent,
        context.obj({ T: PDFString.of("group"), Kids: [ref, sibling] }),
      );
      form.acroForm.addField(parent);
    }
  }
  return document.save({ updateFieldAppearances: false });
}

const annots = (document: PDFDocument) =>
  document.getPage(0).node.Annots()?.asArray() ?? [];
const names = (document: PDFDocument) =>
  document
    .getForm()
    .getFields()
    .map((field) => field.getName());

describe("detachSignatures", () => {
  for (const shape of ["merged", "kids"] as const) {
    test(`takes an empty ${shape} signature field off`, async () => {
      const document = await PDFDocument.load(await source({ shape }));
      detachSignatures(document);
      expect(names(document)).toEqual([]);
      expect(annots(document)).toEqual([]);
    });

    test(`lets a form with an empty ${shape} signature be written`, async () => {
      const written = await PDFDocument.load(
        await writeFillable(await source({ shape }), []),
      );
      expect(names(written)).toEqual([]);
      expect(annots(written)).toEqual([]);
    });
  }

  test("keeps a parent that still holds another field", async () => {
    const document = await PDFDocument.load(
      await source({ shape: "kids", grouped: true }),
    );
    detachSignatures(document);
    expect(names(document)).toEqual(["group.note"]);
  });

  test("still draws the value of a text field beside it", async () => {
    const sourced = await source({ shape: "kids", text: true });
    const written = await PDFDocument.load(await writeFillable(sourced, []));
    expect(names(written)).toEqual([]);
    // pdf-lib's flattening leaves a dangling reference to the text widget:
    // no annotation is left behind it.
    for (const ref of annots(written)) {
      expect(written.context.lookup(ref)).toBeUndefined();
    }
    const drawn = written.getPage(0).node.Resources();
    const objects = drawn?.lookup(PDFName.of("XObject"));
    expect(String(objects)).toContain("FlatWidget");
  });

  test("leaves a form without a signature field alone", async () => {
    const document = await PDFDocument.load(
      await source({ shape: "none", text: true }),
    );
    detachSignatures(document);
    expect(names(document)).toEqual(["old"]);
    expect(annots(document)).toHaveLength(1);
  });
});
