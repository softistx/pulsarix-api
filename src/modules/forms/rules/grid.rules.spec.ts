import { describe, expect, test } from "bun:test";
import type { FieldKind } from "../../fields/public";
import type { FormField } from "../models";
import {
  effectiveSpan,
  gridIssues,
  isWide,
  spanFor,
  widthOf,
} from "./grid.rules";
import { custom, group, predefined } from "./preset-fields.rules";

const choice = (kind: FieldKind, count: number) =>
  custom("c", [], {
    kind,
    options: Array.from({ length: count }, (_, at) => ({
      id: `${at}`,
      code: "",
      label: `${at}`,
      colour: "#000000",
    })),
  });

const wide: [string, FormField, boolean][] = [
  ["title", predefined("title"), false],
  ["email", predefined("email"), false],
  ["type", predefined("type"), true],
  ["impact", predefined("impact"), true],
  ["description", predefined("description"), true],
  ["attachments", predefined("attachments"), true],
  ["a short text", custom("t", []), false],
  ["a long text", custom("t", [], { multiline: true }), true],
  ["a number", custom("n", [], { kind: "number" }), false],
  ["a date", custom("d", [], { kind: "date" }), false],
  ["4 choices, drawn as chips", choice("singleChoice", 4), true],
  ["5 choices, a select", choice("singleChoice", 5), false],
  ["4 multiple choices", choice("multiChoice", 4), true],
  ["5 multiple choices", choice("multiChoice", 5), false],
];

describe("grid", () => {
  test.each(wide)("%s", (_, field, expected) => {
    expect(isWide(field)).toBe(expected);
  });

  test("a wide question takes the row, whatever its span", () => {
    const long = predefined("description", { span: 1 });
    expect(effectiveSpan(long, 3)).toBe(3);
    expect(effectiveSpan(predefined("title", { span: 2 }), 3)).toBe(2);
    expect(effectiveSpan(predefined("title", { span: 4 }), 3)).toBe(3);
    expect(effectiveSpan(predefined("title"), 3)).toBe(1);
  });

  test.each([
    [1, 1, "full"],
    [1, 2, "half"],
    [1, 3, "third"],
    [2, 3, "twoThirds"],
    [1, 4, "third"],
    [2, 4, "half"],
    [3, 4, "twoThirds"],
    [4, 4, "full"],
  ] as const)("%i of %i columns is %s", (span, columns, width) => {
    expect(widthOf(span, columns)).toBe(width);
  });

  test("a width has a span only when the columns can say it", () => {
    expect(spanFor("half", 2)).toBe(1);
    expect(spanFor("half", 3)).toBeUndefined();
    expect(spanFor("twoThirds", 3)).toBe(2);
    expect(spanFor("full", 4)).toBe(4);
    expect(spanFor("auto", 2)).toBeUndefined();
  });

  test("columns are 1 to 4 and a span fits them", () => {
    const issuesOf = (columns: number | null, span: number) =>
      gridIssues(group("g", [predefined("title", { span })], { columns })).map(
        ({ path }) => path,
      );
    expect(issuesOf(null, 9)).toEqual([]);
    expect(issuesOf(4, 4)).toEqual([]);
    expect(issuesOf(0, 1)).toEqual(["groups.g.columns"]);
    expect(issuesOf(5, 1)).toEqual(["groups.g.columns"]);
    expect(issuesOf(2, 3)).toEqual(["fields.title.span"]);
    expect(issuesOf(2, 0)).toEqual(["fields.title.span"]);
  });

  test("the span of a wide question is not checked", () => {
    const long = predefined("description", { span: 4 });
    expect(gridIssues(group("g", [long], { columns: 2 }))).toEqual([]);
  });
});
