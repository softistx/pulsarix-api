// Where everything of a generated document falls, page by page. A heading is
// never left at the foot of a page, a label stays with its box, and a question
// that does not fit what is left starts the next page.
import type { DocumentField } from "../models";
import {
  type Block,
  CONTENT_HEIGHT,
  headingBlocks,
  MARGIN,
  type Mark,
  type Measure,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  questionBlocks,
  textBlocks,
} from "./form-blocks.rules";
import { gridRows, type PlacedCell } from "./form-grid.rules";
import { type NoteBlocks, noteBlocks } from "./form-note-blocks.rules";
import { rowBlock } from "./form-row-blocks.rules";
import type {
  FormContent,
  FormQuestion,
  FormSection,
} from "./form-template.rules";

export interface FormLayout {
  pages: Mark[][];
  fields: DocumentField[];
}

const span = (blocks: readonly Block[]) =>
  blocks.reduce((sum, b, i) => sum + b.height + (i ? b.gap : 0), 0);

// Keeps the blocks up to `end` on one page, from the first one that can.
function keep(blocks: readonly Block[], end: number) {
  for (const [i, block] of blocks.entries()) {
    const room = span(blocks.slice(i, end));
    if (room > CONTENT_HEIGHT) continue;
    block.need = Math.max(block.need ?? 0, room);
    return;
  }
}

// What is placed together: a question, or a form's block.
interface Unit extends NoteBlocks {
  // A question stays on one page when a page can hold it.
  whole: boolean;
}

// A question on the whole width of the page.
function alone(question: FormQuestion, measure: Measure): Unit {
  return { ...questionBlocks(question, measure), leads: false, whole: true };
}

// A row of the grid is one block. One taller than a page, or a question that
// has the row to itself, is set on the whole width.
function rowUnits(
  row: readonly (PlacedCell & { question: FormQuestion })[],
  columns: number,
  measure: Measure,
): Unit[] {
  const whole = () => row.map(({ question }) => alone(question, measure));
  if (row.length === 1 && row[0]?.span === columns) return whole();
  const block = rowBlock(row, columns, measure);
  if (block.height > CONTENT_HEIGHT) return whole();
  return [{ blocks: [block], head: 1, leads: false, whole: true }];
}

// The questions of a section as units, each with where its first one stands.
function asked(section: FormSection, measure: Measure) {
  const { questions, columns, notes = [] } = section;
  if (!columns) {
    return questions.map((one, at) => ({ at, units: [alone(one, measure)] }));
  }
  const cells = questions.flatMap((one) => (one.cell ? [one.cell] : []));
  const breaks = new Set(notes.map((note) => note.after));
  const grid = gridRows(cells, columns, breaks);
  return grid.rows.map((placed) => {
    const row = placed.flatMap((cell) => {
      const question = questions[cell.at];
      return question ? [{ ...cell, question }] : [];
    });
    return { at: row[0]?.at ?? 0, units: rowUnits(row, grid.columns, measure) };
  });
}

function unitsOf(section: FormSection, measure: Measure): Unit[] {
  const blocks = headingBlocks(section, measure);
  const notes = section.notes ?? [];
  const placed = (after: number) =>
    notes
      .filter((note) => note.after === after)
      .map((note) => ({ ...noteBlocks(note, measure), whole: false }));
  return [
    { blocks, head: 0, leads: true, whole: false },
    ...asked(section, measure).flatMap(({ at, units }) => [
      ...placed(at),
      ...units,
    ]),
    ...placed(section.questions.length),
  ];
}

// A unit with the headings waiting for it, marked to break together.
function joined(before: readonly Block[], unit: Unit): Block[] {
  const { blocks, head } = unit;
  const all = [...before, ...blocks];
  const whole = unit.whole && span(all) <= CONTENT_HEIGHT;
  keep(all, whole ? all.length : before.length + head);
  // The headings could not take the whole question with them.
  if (unit.whole && !whole && span(blocks) <= CONTENT_HEIGHT) {
    keep(blocks, head);
  }
  return all;
}

// The units in order, each heading going with what comes after it. The last
// unit, the signature, is never a heading, so none is left waiting.
function flowed(units: readonly Unit[]): Block[] {
  const placed: Block[] = [];
  let waiting: Block[] = [];
  for (const unit of units) {
    if (unit.leads) waiting.push(...unit.blocks);
    else {
      placed.push(...joined(waiting, unit));
      waiting = [];
    }
  }
  return placed;
}

function signatureUnit({ signature }: FormContent, measure: Measure): Unit {
  const blocks = [
    ...textBlocks(`${signature.label} *`, measure, { size: 10.5, gap: 30 }),
    ...questionBlocks(
      { label: "", help: "", marked: false, inputs: [signature] },
      measure,
    ).blocks.filter((block) => block.fields),
  ];
  return { blocks, head: blocks.length, leads: false, whole: false };
}

function stacked(content: FormContent, measure: Measure): Block[] {
  return [
    ...textBlocks(content.title, measure, { size: 18, gap: 0 }),
    ...textBlocks(content.intro, measure, {
      size: 10.5,
      tone: "muted",
      gap: 8,
    }),
    ...flowed([
      ...content.sections.flatMap((one) => unitsOf(one, measure)),
      signatureUnit(content, measure),
    ]),
  ];
}

// A block's marks and fields, moved down to `top` on its page.
function place(block: Block, top: number, page: number, into: FormLayout) {
  into.pages[page]?.push(
    ...block.marks.map((mark) => ({ ...mark, y: mark.y + top })),
  );
  for (const { input, area } of block.fields ?? []) {
    const { caption: _, ...field } = input;
    into.fields.push({
      ...field,
      page,
      x: area.x / PAGE_WIDTH,
      y: (area.y + top) / PAGE_HEIGHT,
      width: area.width / PAGE_WIDTH,
      height: area.height / PAGE_HEIGHT,
    });
  }
}

export function layoutForm(content: FormContent, measure: Measure) {
  const layout: FormLayout = { pages: [[]], fields: [] };
  const bottom = PAGE_HEIGHT - MARGIN;
  let y = MARGIN;
  for (const block of stacked(content, measure)) {
    let top = y === MARGIN ? y : y + block.gap;
    if (y > MARGIN && top + (block.need ?? block.height) > bottom) {
      layout.pages.push([]);
      top = MARGIN;
    }
    place(block, top, layout.pages.length - 1, layout);
    y = top + block.height;
  }
  return layout;
}
