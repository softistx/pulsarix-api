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
import type { FormContent, FormSection } from "./form-template.rules";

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

function sectionBlocks(section: FormSection, measure: Measure): Block[] {
  const heading = headingBlocks(section, measure);
  return section.questions.flatMap((question, i) => {
    const { blocks, head } = questionBlocks(question, measure);
    const before = i === 0 ? heading : [];
    const all = [...before, ...blocks];
    const whole = span(all) <= CONTENT_HEIGHT;
    keep(all, whole ? all.length : before.length + head);
    // The heading could not take the whole question with it.
    if (!whole && i === 0 && span(blocks) <= CONTENT_HEIGHT) {
      keep(blocks, head);
    }
    return all;
  });
}

function stacked(content: FormContent, measure: Measure): Block[] {
  const signature = [
    ...textBlocks(`${content.signature.label} *`, measure, {
      size: 10.5,
      gap: 30,
    }),
    ...questionBlocks(
      { label: "", help: "", marked: false, inputs: [content.signature] },
      measure,
    ).blocks.filter((block) => block.field),
  ];
  keep(signature, signature.length);
  return [
    ...textBlocks(content.title, measure, { size: 18, gap: 0 }),
    ...textBlocks(content.intro, measure, {
      size: 10.5,
      tone: "muted",
      gap: 8,
    }),
    ...content.sections.flatMap((one) => sectionBlocks(one, measure)),
    ...signature,
  ];
}

// A block's marks and field, moved down to `top` on its page.
function place(block: Block, top: number, page: number, into: FormLayout) {
  into.pages[page]?.push(
    ...block.marks.map((mark) => ({ ...mark, y: mark.y + top })),
  );
  if (!block.field) return;
  const { input, area } = block.field;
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
