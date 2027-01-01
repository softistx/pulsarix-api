import { describe, expect, test } from "bun:test";
import { parseMarkdown } from "../../forms/public";
import type { Block, Mark } from "./form-blocks.rules";
import { noteBlocks } from "./form-note-blocks.rules";
import type { FormNote } from "./form-notes.rules";

const measure = (text: string, size: number) => text.length * size * 0.5;

const note = (kind: FormNote["kind"], source = "", word = ""): FormNote => ({
  after: 0,
  kind,
  word,
  body: parseMarkdown(source),
});

const texts = (blocks: Block[]) =>
  blocks.flatMap((block) =>
    block.marks.filter(
      (mark): mark is Extract<Mark, { type: "text" }> => mark.type === "text",
    ),
  );

const made = (given: FormNote) => noteBlocks(given, measure);

describe("noteBlocks", () => {
  test("marks the items of a list, numbered from where it starts", () => {
    const bullets = texts(made(note("text", "- a\n- b")).blocks);
    expect(bullets.map((m) => m.text)).toEqual(["a", "•", "b", "•"]);
    const numbers = texts(made(note("text", "3. c\n4. d")).blocks);
    expect(numbers.map((m) => m.text)).toEqual(["c", "3.", "d", "4."]);
    expect(numbers[0]?.x).toBeGreaterThan(numbers[1]?.x ?? 0);
  });

  test("sets a heading in bold, leading what follows", () => {
    const heading = made(note("heading", "Title"));
    expect(heading.leads).toBe(true);
    expect(texts(heading.blocks)[0]).toMatchObject({ face: "bold" });
    expect(made(note("text", "Body")).leads).toBe(false);
  });

  test("sets a callout behind an unbroken bar, its tone in words", () => {
    const { blocks } = made(note("callout", "one\n\ntwo", "Attention"));
    expect(texts(blocks)[0]).toMatchObject({
      text: "Attention",
      face: "bold",
    });
    for (const [i, block] of blocks.entries()) {
      if (i) expect(block.gap).toBe(0);
      expect(block.marks[0]).toMatchObject({
        type: "bar",
        y: 0,
        height: block.height,
      });
    }
  });

  test("draws a separator as a rule", () => {
    const { blocks } = made(note("separator"));
    expect(blocks.map((b) => b.marks[0]?.type)).toEqual(["rule"]);
  });
});
