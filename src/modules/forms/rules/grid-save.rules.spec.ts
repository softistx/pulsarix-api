import { describe, expect, test } from "bun:test";
import type { FormDefinition } from "../models";
import { type FieldInput, type GroupInput, toDefinition } from "./draft.rules";

const q = (id: string, more: Partial<FieldInput> = {}): FieldInput => ({
  id,
  source: "custom",
  kind: "text",
  ...more,
});

const save = (
  fields: FieldInput[],
  more: Partial<GroupInput> = {},
  stored?: FormDefinition,
) =>
  toDefinition({ groups: [{ id: "g", fields, ...more }] }, undefined, {
    ...(stored ? { stored } : {}),
  }).definition;

const cellsOf = (definition: FormDefinition) =>
  definition.groups[0]?.fields.map(
    ({ id, span, newLine, width }) =>
      `${id} ${newLine ? "^" : ""}${span} ${width}`,
  );
const columnsOf = (definition: FormDefinition) => definition.groups[0]?.columns;
const flagOf = (definition: FormDefinition) =>
  definition.groups[0]?.mixedWidths;

// Laid out in the grid editor: a half and a quarter, then one on its own line.
const laid = save(
  [q("a", { span: 2 }), q("b", { span: 1 }), q("c", { newLine: true })],
  { columns: 4 },
);
// The same questions as an older caller sends them back.
const echoed = [
  q("a", { width: "half" }),
  q("b", { width: "third" }),
  q("c", { width: "third" }),
];

describe("a save that sends the grid", () => {
  test("keeps it, and derives the widths", () => {
    expect(columnsOf(laid)).toBe(4);
    expect(cellsOf(laid)).toEqual(["a 2 half", "b 1 third", "c ^1 third"]);
  });

  test("a wide question takes every column", () => {
    const saved = save([q("a", { multiline: true, span: 1 })], { columns: 3 });
    expect(cellsOf(saved)).toEqual(["a 3 full"]);
  });

  test("what is left out keeps the stored place", () => {
    const saved = save([q("a"), q("b"), q("c")], { columns: 4 }, laid);
    expect(cellsOf(saved)).toEqual(cellsOf(laid));
  });

  test("fewer columns narrow the spans left out", () => {
    const saved = save([q("a"), q("b"), q("c")], { columns: 1 }, laid);
    expect(cellsOf(saved)).toEqual(["a 1 full", "b 1 full", "c ^1 full"]);
  });

  test("a span alone keeps the stored columns", () => {
    const saved = save([q("a", { span: 3 }), q("b"), q("c")], {}, laid);
    expect(columnsOf(saved)).toBe(4);
    expect(cellsOf(saved)?.[0]).toBe("a 3 twoThirds");
  });
});

describe("a save that knows widths only", () => {
  test("a new form is packed as its widths read", () => {
    const saved = save([q("a", { width: "half" }), q("b", { width: "half" })]);
    expect(columnsOf(saved)).toBe(2);
    expect(cellsOf(saved)).toEqual(["a 1 half", "b 1 half"]);
  });

  test("a grid never edited follows the widths", () => {
    const stored = save([q("a"), q("b")]);
    const saved = save(
      [q("a", { width: "third" }), q("b", { width: "twoThirds" })],
      {},
      stored,
    );
    expect(columnsOf(saved)).toBe(3);
    expect(cellsOf(saved)).toEqual(["a 1 third", "b 2 twoThirds"]);
  });

  test("an edited grid is kept while the widths are those sent", () => {
    const saved = save(echoed, {}, laid);
    expect(columnsOf(saved)).toBe(4);
    expect(cellsOf(saved)).toEqual(cellsOf(laid));
  });

  test("and through a reorder, a removal and an addition", () => {
    const [a, b] = echoed as [FieldInput, FieldInput];
    const saved = save([b, a, q("d")], {}, laid);
    expect(columnsOf(saved)).toBe(4);
    expect(cellsOf(saved)).toEqual(["b 1 third", "a 2 half", "d 1 auto"]);
  });

  test("a changed width the columns can say moves that question only", () => {
    const [, b, c] = echoed as [FieldInput, FieldInput, FieldInput];
    const saved = save([q("a", { width: "full" }), b, c], {}, laid);
    expect(cellsOf(saved)).toEqual(["a 4 full", "b 1 third", "c ^1 third"]);
  });

  test("one they cannot say repacks the group", () => {
    const stored = save([q("a"), q("b", { newLine: true })], { columns: 2 });
    const saved = save(
      [q("a", { width: "third" }), q("b", { width: "third" })],
      {},
      stored,
    );
    expect(columnsOf(saved)).toBe(3);
    expect(cellsOf(saved)).toEqual(["a 1 third", "b 1 third"]);
  });
});

describe("the flag of mixed widths", () => {
  const mixed = [q("a", { width: "third" }), q("b", { width: "half" })];
  const flagged = save(mixed);

  test("is set by halves with thirds, and kept", () => {
    expect(flagOf(flagged)).toBe(true);
    expect(flagOf(save(mixed, {}, flagged))).toBe(true);
    const grid = save([q("a"), q("b")], { columns: 3 }, flagged);
    expect(flagOf(grid)).toBe(true);
  });

  test("once cleared stays cleared", () => {
    const cleared = save(mixed, { mixedWidths: false }, flagged);
    expect(flagOf(cleared)).toBe(false);
    expect(flagOf(save(mixed, {}, cleared))).toBe(false);
    const grid = save([q("a"), q("b")], { columns: 3 }, cleared);
    expect(flagOf(grid)).toBe(false);
  });
});
