// The source PDF of a template made from a form: its texts and the light boxes
// the fields are later placed on. Used through the PDF port alone.
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import { fontBytes } from "./documents.pdf-font";
import { type Mark, PAGE_HEIGHT, PAGE_WIDTH } from "./rules/form-blocks.rules";
import { layoutForm } from "./rules/form-layout.rules";
import type { FormContent } from "./rules/form-template.rules";

const TONES = { ink: rgb(0.1, 0.1, 0.12), muted: rgb(0.38, 0.38, 0.42) };
const BORDER = rgb(0.68, 0.68, 0.74);

function draw(page: PDFPage, mark: Mark, font: PDFFont) {
  const { x, y } = mark;
  if (mark.type === "text") {
    const { text, size, tone } = mark;
    const color = TONES[tone];
    page.drawText(text, { x, y: PAGE_HEIGHT - y, size, font, color });
    return;
  }
  if (mark.type === "rule") {
    page.drawLine({
      start: { x, y: PAGE_HEIGHT - y },
      end: { x: x + mark.width, y: PAGE_HEIGHT - y },
      thickness: 0.5,
      color: BORDER,
    });
    return;
  }
  const { width, height } = mark;
  page.drawRectangle({
    x,
    y: PAGE_HEIGHT - y - height,
    width,
    height,
    borderWidth: 0.75,
    borderColor: BORDER,
  });
}

// The file and the fields that go on it, in one pass.
export async function writeFormPdf(content: FormContent) {
  const document = await PDFDocument.create();
  document.registerFontkit(fontkit);
  const font = await document.embedFont(await fontBytes(), { subset: true });
  const { pages, fields } = layoutForm(content, (text, size) =>
    font.widthOfTextAtSize(text, size),
  );
  for (const marks of pages) {
    const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    for (const mark of marks) draw(page, mark, font);
  }
  document.setTitle(content.title);
  const bytes = (await document.save()) as Uint8Array<ArrayBuffer>;
  return { bytes, fields, pageCount: pages.length };
}
