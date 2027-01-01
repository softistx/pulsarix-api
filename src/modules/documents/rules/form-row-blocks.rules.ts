// The questions of one row side by side, in one block, so that no page cuts
// it. Their boxes start on one line, under the tallest label.
import {
  type Block,
  CONTENT_WIDTH,
  MARGIN,
  type Measure,
  questionBlocks,
} from "./form-blocks.rules";
import type { PlacedCell } from "./form-grid.rules";
import type { FormQuestion } from "./form-template.rules";

const GUTTER = 14;

function frameOf({ column, span }: PlacedCell, columns: number) {
  const one = (CONTENT_WIDTH - (columns - 1) * GUTTER) / columns;
  return {
    x: MARGIN + column * (one + GUTTER),
    width: span * one + (span - 1) * GUTTER,
  };
}

// Blocks one under the other from `top`, as a single one's marks and fields.
function piled(blocks: readonly Block[], top: number) {
  const pile: Required<Pick<Block, "marks" | "fields" | "height">> = {
    marks: [],
    fields: [],
    height: top,
  };
  for (const [i, block] of blocks.entries()) {
    const y = pile.height + (i ? block.gap : 0);
    pile.marks.push(...block.marks.map((m) => ({ ...m, y: m.y + y })));
    for (const { input, area } of block.fields ?? []) {
      pile.fields.push({ input, area: { ...area, y: area.y + y } });
    }
    pile.height = y + block.height;
  }
  return pile;
}

export function rowBlock(
  row: readonly (PlacedCell & { question: FormQuestion })[],
  columns: number,
  measure: Measure,
): Block {
  const cells = row.map((cell) => {
    const frame = frameOf(cell, columns);
    const { blocks, head } = questionBlocks(cell.question, measure, frame);
    // The head ends with the first box: what precedes it is the label.
    const label = piled(blocks.slice(0, head - 1), 0);
    return { label, boxes: blocks.slice(head - 1) };
  });
  const under = Math.max(...cells.map((cell) => cell.label.height));
  const made = cells.map(({ label, boxes }) => {
    const below = piled(boxes, under + (boxes[0]?.gap ?? 0));
    return {
      marks: [...label.marks, ...below.marks],
      fields: below.fields,
      height: below.height,
    };
  });
  return {
    gap: 16,
    height: Math.max(...made.map((cell) => cell.height)),
    marks: made.flatMap((cell) => cell.marks),
    fields: made.flatMap((cell) => cell.fields),
  };
}
