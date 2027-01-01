import { describe, expect, test } from "bun:test";
import type { FormDefinition, FormField } from "../../forms/public";
import {
  CONTENT_WIDTH,
  MARGIN,
  PAGE_HEIGHT,
  PAGE_WIDTH,
} from "./form-blocks.rules";
import { layoutForm } from "./form-layout.rules";
import { formContent } from "./form-template.rules";

const measure = (text: string, size: number) => text.length * size * 0.5;
const texts = (label: string) => [{ language: "en", label }];

const field = (id: string, more: Partial<FormField> = {}): FormField => ({
  id,
  code: id,
  source: "custom",
  kind: "text",
  options: [],
  labels: texts(id),
  helps: [],
  required: false,
  hidden: false,
  multiline: false,
  width: "auto",
  span: 1,
  newLine: false,
  condition: null,
  hostKey: null,
  choices: [],
  optionLabels: [],
  ...more,
});

const made = (columns: number | null, ...fields: FormField[]) => {
  const definition: FormDefinition = {
    title: texts("Form"),
    intro: [],
    thanks: [],
    groups: [
      {
        id: "g",
        title: texts("Group"),
        help: [],
        condition: null,
        columns,
        mixedWidths: false,
        fields,
      },
    ],
  };
  const words = {
    language: "en",
    mainLanguage: "en",
    signature: "Signature",
    callouts: { info: "Info", warning: "Warning", important: "Important" },
  };
  const content = formContent(definition, words);
  return { content, ...layoutForm(content, measure) };
};

const at = (layout: ReturnType<typeof made>, id: string) => {
  const found = layout.fields.find((one) => one.id === id);
  if (!found) throw new Error(`no field ${id}`);
  return {
    page: found.page,
    x: found.x * PAGE_WIDTH,
    y: found.y * PAGE_HEIGHT,
    width: found.width * PAGE_WIDTH,
  };
};

describe("the grid on paper", () => {
  test("sets the questions of a row side by side, inside the margins", () => {
    const layout = made(2, field("a"), field("b"), field("c"));
    const [a, b, c] = [at(layout, "a"), at(layout, "b"), at(layout, "c")];
    expect(b.y).toBe(a.y);
    expect(b.x).toBeGreaterThan(a.x + a.width);
    expect(b.x + b.width).toBeCloseTo(MARGIN + CONTENT_WIDTH);
    expect(c.x).toBe(a.x);
    expect(c.y).toBeGreaterThan(a.y);
    expect(c.width).toBeCloseTo(a.width);
  });

  test("starts the boxes of a row under its tallest label", () => {
    const long = texts("a very long label ".repeat(8).trim());
    const layout = made(2, field("a", { labels: long }), field("b"));
    expect(at(layout, "b").y).toBe(at(layout, "a").y);
    const single = made(2, field("a"), field("b"));
    expect(at(layout, "a").y).toBeGreaterThan(at(single, "a").y);
  });

  test("keeps the whole width for long texts and lists of boxes", () => {
    const layout = made(
      2,
      field("a"),
      field("long", { multiline: true }),
      field("boxes", {
        kind: "multiChoice",
        options: Array.from({ length: 5 }, (_, i) => ({
          id: `o${i}`,
          code: `o${i}`,
          label: `O ${i}`,
          colour: "grey",
        })),
      }),
    );
    expect(at(layout, "long").width).toBeCloseTo(CONTENT_WIDTH);
    expect(at(layout, "boxes_1").x).toBeCloseTo(MARGIN);
  });

  test("ends the row a question left out ends on screen", () => {
    const files = field("files", { source: "attachments", kind: null });
    const layout = made(2, field("a"), files, field("b"));
    expect(at(layout, "b").y).toBeGreaterThan(at(layout, "a").y);
  });

  test("never cuts a row between two pages", () => {
    // Every count of rows before, so each break case comes up.
    for (let before = 0; before < 40; before += 1) {
      const fields = Array.from({ length: before }, (_, i) =>
        field(`q${i}`, { span: 2 }),
      );
      const help = texts("line\n".repeat(6).trim());
      const layout = made(
        2,
        ...fields,
        field("a"),
        field("b", { helps: help }),
      );
      expect(at(layout, "b").page).toBe(at(layout, "a").page);
      const label = layout.pages.findIndex((marks) =>
        marks.some((mark) => mark.type === "text" && mark.text === "a"),
      );
      expect(at(layout, "a").page).toBe(label);
    }
  });

  test("stacks a row taller than a page instead", () => {
    const helps = texts("line\n".repeat(80).trim());
    const layout = made(2, field("a", { helps }), field("b"));
    expect(at(layout, "b").width).toBeCloseTo(CONTENT_WIDTH);
    for (const mark of layout.pages.flat()) {
      expect(mark.y).toBeLessThanOrEqual(PAGE_HEIGHT - MARGIN + 0.01);
    }
  });

  test("prints a form without columns as one written before the grid", () => {
    const fields = [field("a"), field("b", { kind: "date" })];
    const old = made(null, ...fields);
    expect(old.content.sections[0]).not.toHaveProperty("columns");
    expect(old.content.sections[0]?.questions[0]).not.toHaveProperty("cell");
    const one = made(1, ...fields);
    expect(one.pages).toEqual(old.pages);
    expect(one.fields).toEqual(old.fields);
    expect(at(old, "a").width).toBeCloseTo(CONTENT_WIDTH);
    expect(at(old, "b").width).toBeCloseTo(160);
  });
});
