import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import {
  checkedOptions,
  foldedName,
  heldPlaces,
  listed,
  mergedOptions,
  mergedTexts,
  optionIssues,
  textIssues,
} from "./fields.rules";

const red = "#ff0000";

describe("custom field rules", () => {
  test("a name folds case and accents", () => {
    expect(foldedName("  Évaluation ")).toBe(foldedName("evaluation"));
  });

  test("a choice field needs options, the other kinds refuse them", () => {
    const one = [{ label: "A", colour: red }];
    expect(optionIssues("singleChoice", [])).toEqual([
      { path: "options", code: "validation.errors.required" },
    ]);
    expect(optionIssues("text", one)).toEqual([
      { path: "options", code: "validation.errors.invalid" },
    ]);
    expect(optionIssues("text", [])).toEqual([]);
    expect(optionIssues("multiChoice", one)).toEqual([]);
  });

  test("an option is refused for its label, colour or repeated id", () => {
    const id = new ObjectId().toHexString();
    const issues = optionIssues("singleChoice", [
      { id, label: "Élevé", colour: red },
      { id, label: "eleve", colour: "red" },
      { label: " ", colour: red },
    ]);
    expect(issues.map((i) => i.path)).toEqual([
      "options.1.label",
      "options.1.colour",
      "options.1.id",
      "options.2.label",
    ]);
  });

  test("options keep their ids, and an unknown id is refused", () => {
    const current = [{ id: new ObjectId(), label: "A", colour: red }];
    const id = current[0]?.id.toHexString() ?? "";
    const merged = mergedOptions(current, [
      { label: "B", colour: red },
      { id, label: " A2 ", colour: red },
    ]);
    expect(merged?.map((o) => o.label)).toEqual(["B", "A2"]);
    expect(merged?.[1]?.id.toHexString()).toBe(id);
    expect(
      mergedOptions(current, [{ id: "nope", label: "A", colour: red }]),
    ).toBeNull();
  });

  test("lists the active fields in order, then the archived by name", () => {
    const field = (nameKey: string, order: number, archived = false) => ({
      nameKey,
      order,
      archivedAt: archived ? new Date() : null,
    });
    const fields = [
      field("z", 1),
      field("b", 0, true),
      field("y", 0),
      field("a", 3, true),
    ];
    expect(listed(fields, false).map((f) => f.nameKey)).toEqual(["y", "z"]);
    expect(listed(fields, true).map((f) => f.nameKey)).toEqual([
      "y",
      "z",
      "a",
      "b",
    ]);
  });
});

describe("texts and places", () => {
  test("refuses a language given twice or not shipped", () => {
    const paths = textIssues("labels", [
      { language: "en" },
      { language: "en" },
      { language: "xx" },
    ]).map((issue) => issue.path);
    expect(paths).toEqual(["labels.1.language", "labels.2.language"]);
  });

  test("keeps a language left out and drops a blank one", () => {
    const current = [
      { language: "en", label: "a" },
      { language: "fr", label: "b" },
    ];
    expect(mergedTexts(current, [{ language: "fr", label: " " }])).toEqual([
      { language: "en", label: "a" },
    ]);
  });

  test("refuses a list of options a field cannot take", () => {
    const field = { kind: "text" as const, options: [] };
    const option = { label: "x", colour: "#000000" };
    expect(() => checkedOptions(field, [option])).toThrow();
  });

  test("counts every used global field, and own active ones", () => {
    const archivedAt = new Date();
    expect(
      heldPlaces([
        { global: false },
        { global: false, archivedAt },
        { global: true, archivedAt },
      ]),
    ).toBe(2);
  });
});
