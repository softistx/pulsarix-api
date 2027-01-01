import { describe, expect, test } from "bun:test";
import type { FieldWidth, FormField } from "../models";
import { gridded } from "./grid-conversion.rules";
import { custom, group, predefined } from "./preset-fields.rules";

// A short question per width; `long` is a wide one, `hidden` a hidden `auto`.
type Kind = FieldWidth | "long" | "hidden";

const question = (kind: Kind, at: number): FormField =>
  custom(`q${at}`, [], {
    multiline: kind === "long",
    hidden: kind === "hidden",
    width: kind === "long" || kind === "hidden" ? "auto" : kind,
  });

// Each question's span, with `^` where it starts a new line by `newLine`.
function converted(...kinds: Kind[]) {
  const result = gridded(group("g", kinds.map(question)));
  const cells = result.fields
    .map(({ span, newLine }) => `${newLine ? "^" : ""}${span}`)
    .join(" ");
  const flag = result.mixedWidths ? " mixed" : "";
  return `${result.columns}: ${cells}${flag}`;
}

// As widgets pack `width`: autos pair two by two, a lone one takes the row,
// halves and thirds keep their share even alone.
const cases: [Kind[], string][] = [
  [[], "1: "],
  [["auto"], "1: 1"],
  [["full", "long", "auto"], "1: 1 1 1"],
  [["auto", "auto"], "2: 1 1"],
  [["auto", "auto", "auto"], "2: 1 1 2"],
  [["auto", "long", "auto"], "1: 1 1 1"],
  [["half", "half", "half"], "2: 1 1 1"],
  [["half"], "2: 1"],
  [["auto", "half"], "2: 2 1"],
  [["half", "auto"], "2: 1 2"],
  [["half", "auto", "auto"], "2: 1 ^1 1"],
  [["auto", "auto", "half"], "2: 1 1 1"],
  [["half", "full", "half"], "2: 1 2 1"],
  [["third"], "3: 1"],
  [["third", "third", "third", "twoThirds", "third"], "3: 1 1 1 2 1"],
  [["twoThirds", "twoThirds"], "3: 2 2"],
  [["third", "full", "third"], "3: 1 3 1"],
  [["third", "half", "full", "half"], "3: 1 ^1 3 1 mixed"],
  [["half", "half", "third"], "3: 1 1 ^1 mixed"],
  [["twoThirds", "half"], "3: 2 ^1 mixed"],
  [["third", "auto", "auto"], "3: 1 ^1 1 mixed"],
  [["third", "auto"], "3: 1 3"],
  [["auto", "hidden", "auto"], "2: 1 1 1"],
  [["auto", "hidden"], "1: 1 1"],
];

describe("conversion to the grid", () => {
  test.each(cases)("%j is %s", (kinds, expected) => {
    expect(converted(...kinds)).toBe(expected);
  });

  test("keeps every question, in order, with its width", () => {
    const before = group("g", [
      predefined("title", { width: "half" }),
      predefined("description"),
      predefined("email", { width: "third" }),
    ]);
    const after = gridded(before);
    expect(after.fields.map(({ id, width }) => `${id} ${width}`)).toEqual([
      "title half",
      "description auto",
      "email third",
    ]);
  });

  test("a group holding columns is left as it is", () => {
    const done = group("g", [predefined("title", { span: 3 })], { columns: 4 });
    expect(gridded(done)).toBe(done);
  });
});
