// The source PDF of a template made from a form: its texts and the light boxes
// the fields are later placed on. Used through the PDF port alone.
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import { faceDrawing, fontBytes, pointsOf } from "./documents.pdf-font";
import { type Mark, PAGE_HEIGHT, PAGE_WIDTH } from "./rules/form-blocks.rules";
import { layoutForm } from "./rules/form-layout.rules";
import { facesOf } from "./rules/form-notes.rules";
import type { Face } from "./rules/form-rich.rules";
import type { FormContent } from "./rules/form-template.rules";

const TONES = { ink: rgb(0.1, 0.1, 0.12), muted: rgb(0.38, 0.38, 0.42) };
const BORDER = rgb(0.68, 0.68, 0.74);

type Fonts = (face: Face, text: string) => PDFFont;

// The regular face, and the others only when the content is written in them.
async function embedded(
  document: PDFDocument,
  content: FormContent,
): Promise<Fonts> {
  const embed = async (face: Face) =>
    document.embedFont(await fontBytes(face), { subset: true });
  const regular = await embed("regular");
  const notes = content.sections.flatMap((section) => section.notes ?? []);
  const others = new Map<Face, { font: PDFFont; held: Set<number> }>();
  for (const face of facesOf(notes))
    others.set(face, { font: await embed(face), held: await pointsOf(face) });
  return (face, text) => {
    const other = others.get(face);
    if (!other) return regular;
    return faceDrawing(text, face, other.held) === face ? other.font : regular;
  };
}

function draw(page: PDFPage, mark: Mark, fonts: Fonts) {
  const { x, y } = mark;
  if (mark.type === "text") {
    const { text, size, tone } = mark;
    const color = TONES[tone];
    const font = fonts(mark.face ?? "regular", text);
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
  if (mark.type === "bar") {
    const bottom = PAGE_HEIGHT - y - height;
    page.drawRectangle({ x, y: bottom, width, height, color: TONES.muted });
    return;
  }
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
  const fonts = await embedded(document, content);
  const { pages, fields } = layoutForm(content, (text, size, face) =>
    fonts(face ?? "regular", text).widthOfTextAtSize(text, size),
  );
  for (const marks of pages) {
    const page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    for (const mark of marks) draw(page, mark, fonts);
  }
  document.setTitle(content.title);
  const bytes = (await document.save()) as Uint8Array<ArrayBuffer>;
  return { bytes, fields, pageCount: pages.length };
}
