// The pieces a generated document is stacked from: lines of text and boxes,
// each with what it draws and the field it holds.
import type { Face } from "./form-rich.rules";
import type {
  FormInput,
  FormQuestion,
  FormSection,
} from "./form-template.rules";
import { wrapped } from "./wrapping.rules";

// A4 in points.
export const PAGE_WIDTH = 595.28;
export const PAGE_HEIGHT = 841.89;
export const MARGIN = 50;
export const CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
export const CONTENT_HEIGHT = PAGE_HEIGHT - 2 * MARGIN;

export type Measure = (text: string, size: number, face?: Face) => number;
export type Tone = "ink" | "muted";

// `y` is counted downwards; a text's is its baseline.
export type Mark =
  | {
      type: "text";
      text: string;
      x: number;
      y: number;
      size: number;
      tone: Tone;
      // The regular face when left out.
      face?: Face;
    }
  | { type: "box"; x: number; y: number; width: number; height: number }
  | { type: "rule"; x: number; y: number; width: number }
  // A filled strip beside a callout.
  | { type: "bar"; x: number; y: number; width: number; height: number };

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Block {
  height: number;
  // The space above, dropped at the top of a page.
  gap: number;
  marks: Mark[];
  // Several on a row of the grid.
  fields?: { input: FormInput; area: Area }[];
  // The room that must be left to start here, so what follows stays with it.
  need?: number;
}

const BOXES = {
  text: [CONTENT_WIDTH, 22],
  long_text: [CONTENT_WIDTH, 80],
  date: [160, 22],
  choice: [300, 22],
  checkbox: [14, 14],
  signature: [220, 64],
} as const;

interface Style {
  size: number;
  tone?: Tone;
  gap: number;
  indent?: number;
  frame?: Frame | undefined;
}

// The column a text or a box is set in.
export interface Frame {
  x: number;
  width: number;
}

const PAGE_FRAME: Frame = { x: MARGIN, width: CONTENT_WIDTH };

// One block per line; a paragraph of the text starts on its own line.
export function textBlocks(
  text: string,
  measure: Measure,
  { size, tone = "ink", gap, indent = 0, frame = PAGE_FRAME }: Style,
): Block[] {
  if (!text) return [];
  const width = frame.width - indent;
  const lines = text
    .split("\n")
    .flatMap((line) => wrapped(line, width, (l) => measure(l, size)));
  const x = frame.x + indent;
  return lines.map((line, i) => ({
    height: size * 1.35,
    gap: i ? 0 : gap,
    marks: [{ type: "text", text: line, x, y: size, size, tone }],
  }));
}

function boxBlock(input: FormInput, gap: number, frame: Frame): Block {
  const [widest, height] = BOXES[input.kind];
  const width = Math.min(widest, frame.width);
  const area = { x: frame.x, y: 0, width, height };
  return {
    height,
    gap,
    marks: [{ type: "box", ...area }],
    fields: [{ input, area }],
  };
}

// A box to tick with its caption beside it.
function optionBlock(input: FormInput, measure: Measure, frame: Frame): Block {
  const box = boxBlock(input, 6, frame);
  const lines = textBlocks(input.caption ?? "", measure, {
    size: 10.5,
    gap: 0,
    indent: 22,
    frame,
  });
  let y = 0;
  for (const line of lines) {
    box.marks.push(...line.marks.map((mark) => ({ ...mark, y: mark.y + y })));
    y += line.height;
  }
  return { ...box, height: Math.max(box.height, y) };
}

export interface QuestionBlocks {
  blocks: Block[];
  // How many of them are its label, its help and its first field.
  head: number;
}

export function questionBlocks(
  question: FormQuestion,
  measure: Measure,
  frame: Frame = PAGE_FRAME,
): QuestionBlocks {
  const label = question.marked ? `${question.label} *` : question.label;
  const text = [
    ...textBlocks(label, measure, { size: 10.5, gap: 16, frame }),
    ...textBlocks(question.help, measure, {
      size: 8.5,
      tone: "muted",
      gap: 1,
      frame,
    }),
  ];
  const fields = question.inputs.map((input) =>
    input.kind === "checkbox"
      ? optionBlock(input, measure, frame)
      : boxBlock(input, 4, frame),
  );
  return { blocks: [...text, ...fields], head: text.length + 1 };
}

export function headingBlocks(
  section: Pick<FormSection, "title" | "help">,
  measure: Measure,
): Block[] {
  const title = textBlocks(section.title, measure, { size: 13, gap: 26 });
  const last = title.at(-1);
  if (last) {
    const y = last.height + 2;
    last.marks.push({ type: "rule", x: MARGIN, y, width: CONTENT_WIDTH });
    last.height += 4;
  }
  const help = textBlocks(section.help, measure, {
    size: 9.5,
    tone: "muted",
    gap: title.length > 0 ? 3 : 26,
  });
  return [...title, ...help];
}
