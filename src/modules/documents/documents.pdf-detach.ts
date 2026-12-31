import { type PDFDocument, PDFRef, PDFSignature } from "pdf-lib";

// Takes every signature field off the document by hand: an empty one has no
// appearance, which pdf-lib's own removal and flattening need. A field may be
// its own widget or hold them in `Kids`; a parent group goes only once empty.
export function detachSignatures(document: PDFDocument) {
  const form = document.getForm();
  for (const field of form.getFields()) {
    if (!(field instanceof PDFSignature)) continue;
    const kids = field.acroField.Kids()?.asArray() ?? [];
    const refs = [field.ref, ...kids.filter((kid) => kid instanceof PDFRef)];
    for (const page of document.getPages()) {
      for (const ref of refs) page.node.removeAnnot(ref);
    }
    form.acroForm.removeField(field.acroField);
    for (const ref of refs) document.context.delete(ref);
  }
}
