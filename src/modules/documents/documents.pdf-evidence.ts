// The page(s) appended to a signed file, saying what was signed, by whom and
// when. Used by the PDF port alone.
import { type PDFDocument, type PDFFont, rgb } from "pdf-lib";
import { wrapped } from "./rules/wrapping.rules";

export interface EvidenceContent {
  title: string;
  subtitle: string;
  rows: readonly (readonly [label: string, value: string])[];
  footnote: string;
}

// A4 in points.
const PAGE: [number, number] = [595.28, 841.89];
const MARGIN = 50;
const WIDTH = PAGE[0] - 2 * MARGIN;
const GREY = rgb(0.38, 0.38, 0.42);
const BLACK = rgb(0, 0, 0);

interface Line {
  text: string;
  size: number;
  grey: boolean;
  // The space above it.
  gap: number;
}

// A character the font does not hold is shown as "?", never as an empty box.
const shown = (text: string, draws: (text: string) => boolean) =>
  [...text.replace(/\s+/g, " ")]
    .map((character) => (draws(character) ? character : "?"))
    .join("");

function linesOf(
  content: EvidenceContent,
  font: PDFFont,
  draws: (text: string) => boolean,
): Line[] {
  const block = (text: string, size: number, grey: boolean, gap: number) =>
    wrapped(shown(text, draws), WIDTH, (line) =>
      font.widthOfTextAtSize(line, size),
    ).map((line, i): Line => ({ text: line, size, grey, gap: i ? 3 : gap }));
  return [
    ...block(content.title, 18, false, 0),
    ...block(content.subtitle, 11, true, 6),
    ...content.rows.flatMap(([label, value]) => [
      ...block(label, 8.5, true, 14),
      ...block(value, 10.5, false, 4),
    ]),
    ...block(content.footnote, 8.5, true, 24),
  ];
}

export function appendEvidence(
  document: PDFDocument,
  font: PDFFont,
  content: EvidenceContent,
  draws: (text: string) => boolean,
) {
  let page = document.addPage(PAGE);
  let y = PAGE[1] - MARGIN;
  for (const { text, size, grey, gap } of linesOf(content, font, draws)) {
    y -= gap + size;
    if (y < MARGIN) {
      page = document.addPage(PAGE);
      y = PAGE[1] - MARGIN - size;
    }
    const color = grey ? GREY : BLACK;
    page.drawText(text, { x: MARGIN, y, size, font, color });
  }
}
