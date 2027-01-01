import { describe, expect, test } from "bun:test";
import {
  CONTENT_WIDTH,
  headingBlocks,
  questionBlocks,
  textBlocks,
} from "./form-blocks.rules";
import type { FormInput } from "./form-template.rules";

const measure = (text: string, size: number) => text.length * size * 0.5;

const box = (more: Partial<FormInput> = {}): FormInput => ({
  id: "q",
  kind: "text",
  label: "Q",
  required: false,
  options: [],
  ...more,
});

describe("the blocks of a document", () => {
  test("make one block per wrapped line, a gap above the first only", () => {
    const blocks = textBlocks(`${"word ".repeat(60)}\nnext`, measure, {
      size: 10,
      gap: 5,
    });
    expect(blocks.length).toBeGreaterThan(2);
    expect(blocks.map((one) => one.gap)).toEqual([
      5,
      ...blocks.slice(1).map(() => 0),
    ]);
    for (const { marks } of blocks) {
      const [mark] = marks;
      if (mark?.type !== "text") throw new Error("not a text");
      expect(measure(mark.text, 10)).toBeLessThanOrEqual(CONTENT_WIDTH);
    }
    expect(textBlocks("", measure, { size: 10, gap: 5 })).toEqual([]);
  });

  test("count a question's label, help and first field as its head", () => {
    const question = {
      label: "Name",
      help: "As written",
      marked: true,
      inputs: [box()],
    };
    const { blocks, head } = questionBlocks(question, measure);
    expect(head).toBe(3);
    expect(blocks[0]?.marks[0]).toMatchObject({ text: "Name *" });
    expect(blocks[2]?.fields?.[0]?.input.id).toBe("q");
  });

  test("give a box to tick the room of its whole caption", () => {
    const caption = "long ".repeat(50);
    const input = box({ kind: "checkbox", caption });
    const { blocks } = questionBlocks(
      { label: "L", help: "", marked: false, inputs: [input] },
      measure,
    );
    expect(blocks[1]?.height).toBeGreaterThan(14);
    expect(blocks[1]?.marks.length).toBeGreaterThan(2);
  });

  test("rule a section's title", () => {
    const blocks = headingBlocks({ title: "You", help: "Help" }, measure);
    expect(blocks[0]?.marks.map((one) => one.type)).toEqual(["text", "rule"]);
    expect(blocks).toHaveLength(2);
  });
});
