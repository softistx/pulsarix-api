// The layout pieces of a form's block: its lines, its list marks, and the bar
// that sets a callout apart without colour.
import type { MarkdownInline } from "../../forms/public";
import {
  type Block,
  CONTENT_WIDTH,
  MARGIN,
  type Mark,
  type Measure,
} from "./form-blocks.rules";
import { baseFace, type FormNote } from "./form-notes.rules";
import { type Face, richLines, type Span, spansOf } from "./form-rich.rules";

const SIZE = 10.5;
const HEADING = 11.5;
const LINE = 1.4;
const BAR = 2.5;
const PADDING = 12;
const LIST_INDENT = 16;
const PAGE_EDGE = MARGIN + CONTENT_WIDTH;

interface Setting {
  x: number;
  size: number;
  face: Face;
  measure: Measure;
}

// One piece per printed line.
function lines(spans: readonly Span[], at: Setting): Block[] {
  const { x, size, measure } = at;
  const width = PAGE_EDGE - x;
  const widthOf = (text: string, face: Face) => measure(text, size, face);
  return richLines(spans, width, widthOf).map((segments) => ({
    height: size * LINE,
    gap: 0,
    marks: segments.map(
      (segment): Mark => ({
        type: "text",
        text: segment.text,
        x: x + segment.x,
        y: size,
        size,
        tone: "ink",
        ...(segment.face === "regular" ? {} : { face: segment.face }),
      }),
    ),
  }));
}

const spaced = (blocks: Block[], gap: number) => {
  const [first] = blocks;
  if (first) first.gap = gap;
  return blocks;
};

// A list's items, each after its bullet or number.
function listBlocks(
  marks: readonly string[],
  items: readonly MarkdownInline[][],
  at: Setting,
): Block[] {
  const { x, size, measure, face } = at;
  const widest = Math.max(
    ...marks.map((mark) => measure(mark, size, "regular")),
  );
  const indent = Math.max(LIST_INDENT, widest + 6);
  return items.flatMap((item, i) => {
    const text = { ...at, x: x + indent };
    const made = lines(spansOf(item, face), text);
    made[0]?.marks.push({
      type: "text",
      text: marks[i] ?? "",
      x,
      y: size,
      size,
      tone: "ink",
    });
    return spaced(made, i ? 2 : 0);
  });
}

// The paragraphs and lists of a text, a little space between them.
function bodyBlocks(note: FormNote, at: Setting): Block[] {
  return note.body.flatMap((node, i) => {
    if (node.type === "paragraph") {
      const made = lines(spansOf(node.children, at.face), at);
      return spaced(made, i ? 6 : 0);
    }
    const marks = node.items.map((_, n) =>
      node.ordered ? `${node.start + n}.` : "•",
    );
    return spaced(listBlocks(marks, node.items, at), i ? 6 : 0);
  });
}

// The space between two lines goes inside the lower one, so the bar beside
// them is not interrupted and stops with the page.
function barred(blocks: Block[]): Block[] {
  return blocks.map((block) => {
    const height = block.gap + block.height;
    const moved = block.marks.map((m) => ({ ...m, y: m.y + block.gap }));
    const bar: Mark = { type: "bar", x: MARGIN, y: 0, width: BAR, height };
    return { height, gap: 0, marks: [bar, ...moved] };
  });
}

function calloutBlocks(note: FormNote, at: Setting): Block[] {
  const inner = { ...at, x: MARGIN + PADDING };
  const word = lines([{ text: note.word, face: "bold" }], inner);
  const body = spaced(bodyBlocks(note, inner), 2);
  return spaced(barred([...word, ...body]), 12);
}

const separator = (): Block => ({
  height: 1,
  gap: 16,
  marks: [{ type: "rule", x: MARGIN, y: 0, width: CONTENT_WIDTH }],
});

export interface NoteBlocks {
  blocks: Block[];
  // How many of them must start on a same page.
  head: number;
  // Kept with whatever comes next, as a heading and a separator are.
  leads: boolean;
}

export function noteBlocks(note: FormNote, measure: Measure): NoteBlocks {
  const heading = note.kind === "heading";
  const at: Setting = {
    x: MARGIN,
    size: heading ? HEADING : SIZE,
    face: baseFace(note.kind),
    measure,
  };
  if (note.kind === "separator") {
    // A separator goes with what follows, so a heading above it does too.
    return { blocks: [separator()], head: 1, leads: true };
  }
  if (note.kind === "callout") {
    return { blocks: calloutBlocks(note, at), head: 3, leads: false };
  }
  const blocks = spaced(bodyBlocks(note, at), heading ? 18 : 12);
  return { blocks, head: 2, leads: heading };
}
