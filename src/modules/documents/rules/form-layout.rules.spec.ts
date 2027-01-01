import { describe, expect, test } from "bun:test";
import { parseMarkdown } from "../../forms/public";
import { MARGIN, PAGE_HEIGHT, PAGE_WIDTH } from "./form-blocks.rules";
import { layoutForm } from "./form-layout.rules";
import type { FormNote } from "./form-notes.rules";
import type { FormContent, FormQuestion } from "./form-template.rules";
import { draftIssues } from "./templates.rules";

const measure = (text: string, size: number) => text.length * size * 0.5;

const question = (
  id: string,
  kind: "text" | "long_text" | "checkbox" = "text",
  count = 1,
  label = `Question ${id}`,
  help = "",
): FormQuestion => ({
  label,
  help,
  marked: false,
  inputs: Array.from({ length: count }, (_, i) => ({
    id: `${id}_${i}`,
    kind,
    label: id,
    required: false,
    options: [],
    ...(kind === "checkbox" ? { caption: `Option ${i}` } : {}),
  })),
});

const content = (...groups: FormQuestion[][]): FormContent => ({
  title: "Title",
  intro: "Intro",
  sections: groups.map((questions, i) => ({
    title: `Group ${i}`,
    help: "",
    questions,
  })),
  signature: {
    id: "signature",
    kind: "signature",
    label: "Signature",
    required: true,
    options: [],
  },
  skipped: [],
  conditional: [],
  conditionalBlocks: [],
});

// Every field on the page, inside the margins, over no other field.
function sound(made: ReturnType<typeof layoutForm>) {
  expect(draftIssues(made.fields, made.pages.length)).toEqual([]);
  for (const [i, one] of made.fields.entries()) {
    expect((one.y + one.height) * PAGE_HEIGHT).toBeLessThanOrEqual(
      PAGE_HEIGHT - MARGIN + 0.01,
    );
    expect((one.x + one.width) * PAGE_WIDTH).toBeLessThanOrEqual(
      PAGE_WIDTH - MARGIN + 0.01,
    );
    for (const other of made.fields.slice(i + 1)) {
      if (other.page !== one.page) continue;
      expect(other.y).toBeGreaterThanOrEqual(one.y + one.height);
    }
  }
  for (const mark of made.pages.flat()) {
    expect(mark.y).toBeGreaterThanOrEqual(MARGIN);
    expect(mark.y).toBeLessThanOrEqual(PAGE_HEIGHT - MARGIN + 0.01);
  }
}

const pageOf = (made: ReturnType<typeof layoutForm>, text: string) =>
  made.pages.findIndex((marks) =>
    marks.some((mark) => mark.type === "text" && mark.text === text),
  );

const fieldPage = (made: ReturnType<typeof layoutForm>, id: string) =>
  made.fields.find((one) => one.id === id)?.page ?? -1;

const note = (kind: FormNote["kind"], text: string, after = 0): FormNote => ({
  after,
  kind,
  word: "",
  body: parseMarkdown(text),
});

const noted = (questions: FormQuestion[], notes: FormNote[]): FormContent => {
  const made = content(questions);
  Object.assign(made.sections[0] ?? {}, { notes });
  return made;
};

describe("layoutForm with blocks", () => {
  test("prints each block where it stands among the questions", () => {
    const made = layoutForm(
      noted(
        [question("a"), question("b")],
        [note("text", "Before"), note("text", "Between", 1)],
      ),
      measure,
    );
    const order = made.pages
      .flat()
      .flatMap((mark) => (mark.type === "text" ? [mark.text] : []));
    expect(order).toEqual([
      "Title",
      "Intro",
      "Group 0",
      "Before",
      "Question a",
      "Between",
      "Question b",
      "Signature *",
    ]);
  });

  test("never leaves a heading alone at the foot of a page", () => {
    // Every count of lines before, so each break case comes up.
    for (let before = 0; before < 50; before += 1) {
      const notes = [
        note("text", "line\n".repeat(before + 1)),
        note("heading", "Alone"),
        note("separator", ""),
        note("text", "Follows\nand more"),
      ];
      const made = layoutForm(noted([], notes), measure);
      sound(made);
      expect(pageOf(made, "Alone")).toBe(pageOf(made, "Follows"));
    }
  });

  test("breaks a long text over pages, inside the margins", () => {
    const long = note("text", "word ".repeat(3000).trim());
    const made = layoutForm(noted([question("q")], [long]), measure);
    sound(made);
    expect(made.pages.length).toBeGreaterThan(2);
    expect(made.fields.map((one) => one.id)).toEqual(["q_0", "signature"]);
  });

  test("takes a trailing heading along with the signature", () => {
    for (let before = 0; before < 50; before += 1) {
      const notes = [
        note("text", "line\n".repeat(before + 1)),
        note("heading", "Last"),
      ];
      const made = layoutForm(noted([], notes), measure);
      expect(pageOf(made, "Last")).toBe(fieldPage(made, "signature"));
    }
  });
});

describe("layoutForm", () => {
  test("flows many questions over pages, keeping each with its box", () => {
    // Every count of long boxes before, so each break case comes up.
    for (let before = 0; before < 9; before += 1) {
      const first = Array.from({ length: before }, (_, i) =>
        question(`a${i}`, "long_text"),
      );
      const second = Array.from({ length: 20 }, (_, i) => question(`b${i}`));
      const made = layoutForm(content(first, second), measure);
      sound(made);
      expect(made.fields).toHaveLength(before + 21);
      for (const { inputs, label } of [...first, ...second]) {
        expect(pageOf(made, label)).toBe(fieldPage(made, inputs[0]?.id ?? ""));
      }
      expect(pageOf(made, "Group 1")).toBe(fieldPage(made, "b0_0"));
      expect(pageOf(made, "Signature *")).toBe(fieldPage(made, "signature"));
    }
  });

  test("moves a question that does not fit to the next page whole", () => {
    for (let before = 0; before < 25; before += 1) {
      const lines = Array.from({ length: before }, (_, i) => question(`q${i}`));
      const made = layoutForm(
        content([...lines, question("many", "checkbox", 10)]),
        measure,
      );
      sound(made);
      const pages = made.fields
        .filter((one) => one.id.startsWith("many"))
        .map((one) => one.page);
      expect(new Set(pages).size).toBe(1);
      expect(pageOf(made, "Question many")).toBe(pages[0] ?? -1);
    }
  });

  test("splits 50 choices, the label with the first ones", () => {
    const made = layoutForm(content([question("c", "checkbox", 50)]), measure);
    sound(made);
    expect(made.pages.length).toBeGreaterThan(1);
    expect(made.fields).toHaveLength(51);
    expect(pageOf(made, "Question c")).toBe(fieldPage(made, "c_0"));
    expect(pageOf(made, "Group 0")).toBe(fieldPage(made, "c_0"));
  });

  test("flows a label and a help longer than a page", () => {
    const long = "word ".repeat(2000).trim();
    const made = layoutForm(
      content([question("l", "text", 1, long, long), question("after")]),
      measure,
    );
    sound(made);
    expect(made.pages.length).toBeGreaterThan(2);
    for (const marks of made.pages) expect(marks.length).toBeGreaterThan(0);
  });
});
