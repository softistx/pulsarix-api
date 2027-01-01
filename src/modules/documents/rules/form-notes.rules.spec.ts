import { describe, expect, test } from "bun:test";
import type { FormBlock, FormGroup } from "../../forms/public";
import { facesOf, notesOf, noteTexts } from "./form-notes.rules";

const words = {
  language: "fr",
  mainLanguage: "en",
  signature: "Signature",
  callouts: { info: "Info", warning: "Attention", important: "Important" },
};

const block = (
  id: string,
  kind: FormBlock["kind"],
  text: string,
  more: Partial<FormBlock> = {},
): FormBlock => ({
  id,
  kind,
  tone: null,
  texts: text ? [{ language: "en", label: text }] : [],
  condition: null,
  ...more,
});

const shown = {
  match: "all" as const,
  rules: [{ question: "q", operator: "filled" as const, values: [] }],
};

const group = (blocks: FormBlock[], order: string[], condition = false) =>
  ({
    id: "g",
    title: [],
    help: [],
    condition: condition ? shown : null,
    columns: null,
    mixedWidths: false,
    fields: [],
    blocks,
    order,
  }) as unknown as FormGroup;

const made = (given: FormGroup, printed: string[] = []) =>
  notesOf(given, words, new Set(printed));

describe("notesOf", () => {
  test("places each block after the questions printed before it", () => {
    const given = group(
      [block("a", "heading", "A"), block("b", "separator", "")],
      ["a", "one", "skipped", "b"],
    );
    const { notes } = made(given, ["one"]);
    expect(notes.map((n) => [n.kind, n.after])).toEqual([
      ["heading", 0],
      ["separator", 1],
    ]);
  });

  test("reads the language asked, else the form's own", () => {
    const both = block("a", "text", "", {
      texts: [
        { language: "en", label: "Read" },
        { language: "fr", label: "Lire" },
      ],
    });
    const given = group([both, block("b", "text", "Only")], ["a", "b"]);
    expect(made(given).notes.flatMap(noteTexts)).toEqual([
      "",
      "Lire",
      "",
      "Only",
    ]);
  });

  test("keeps a heading plain, and drops a block with nothing to print", () => {
    const given = group(
      [block("a", "heading", "**Not** bold"), block("b", "text", " 🙂 ")],
      ["a", "b"],
    );
    const { notes } = made(given);
    expect(notes).toHaveLength(1);
    expect(noteTexts(notes[0] as (typeof notes)[number])).toEqual([
      "",
      "**Not** bold",
    ]);
  });

  test("names a callout's tone, information when none is given", () => {
    const given = group(
      [
        block("a", "callout", "x", { tone: "warning" }),
        block("b", "callout", "y"),
      ],
      ["a", "b"],
    );
    expect(made(given).notes.map((n) => n.word)).toEqual(["Attention", "Info"]);
  });

  test("lists the conditional blocks, never a separator", () => {
    const own = group(
      [
        block("a", "text", "**Seen**\n\n- one\n- two", { condition: shown }),
        block("b", "separator", "", { condition: shown }),
        block("c", "text", "Always"),
      ],
      ["a", "b", "c"],
    );
    expect(made(own).conditional).toEqual([
      { blockId: "a", text: "Seen one two" },
    ]);
    const held = group([block("c", "text", "x".repeat(300))], ["c"], true);
    expect(made(held).conditional[0]?.text).toHaveLength(200);
  });
});

describe("facesOf", () => {
  test("names only the faces written with", () => {
    const plain = group([block("a", "text", "plain")], ["a"]);
    expect(facesOf(made(plain).notes)).toEqual([]);
    const rich = group(
      [block("a", "text", "*i* ***b***"), block("h", "heading", "H")],
      ["a", "h"],
    );
    expect(facesOf(made(rich).notes).sort()).toEqual([
      "bold",
      "boldItalic",
      "italic",
    ]);
  });
});
