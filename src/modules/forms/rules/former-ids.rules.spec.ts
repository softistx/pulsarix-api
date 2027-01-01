import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import type { FormDefinition, FormField } from "../models";
import {
  aliasedMappings,
  keptFormerIds,
  reidentified,
} from "./former-ids.rules";

const option = (id: string, label = id, formerIds?: string[]) => ({
  id,
  code: "",
  label,
  colour: "#000000",
  ...(formerIds && { formerIds }),
});

const definition = (
  options: FormField["options"],
  customFieldId?: string,
): FormDefinition => ({
  title: [],
  intro: [],
  thanks: [],
  groups: [
    {
      id: "main",
      title: [],
      help: [],
      condition: null,
      columns: null,
      mixedWidths: false,
      fields: [{ id: "team", customFieldId, options } as FormField],
    },
  ],
});

const optionsOf = (of: FormDefinition) => of.groups[0]?.fields[0]?.options;

describe("the former ids of options", () => {
  test("keeps every id an option had, never its current one", () => {
    const first = reidentified(option("a"), "b");
    expect(first.formerIds).toEqual(["a"]);
    expect(reidentified(first, "c").formerIds).toEqual(["b", "a"]);
    expect(reidentified(first, "a").formerIds).toEqual(["b"]);
    expect(reidentified(first, "b")).toBe(first);
  });

  test("keeps those of the stored draft on a save, by option id", () => {
    const stored = definition([option("b", "Blue", ["a"])], "field");
    const saved = keptFormerIds(definition([option("b", "Navy")]), stored);
    expect(optionsOf(saved)?.[0]?.formerIds).toEqual(["a"]);
  });

  test("matches by label only when the save links the question", () => {
    const stored = definition([option("a", "Blue")]);
    const linking = definition([option("b", " blue ")], "field");
    expect(optionsOf(keptFormerIds(linking, stored))?.[0]?.formerIds).toEqual([
      "a",
    ]);
    const renamed = definition([option("b", "Blue")]);
    expect(keptFormerIds(renamed, stored)).toEqual(renamed);
    expect(keptFormerIds(linking, undefined)).toEqual(linking);
  });

  test("says a pair under every id of its option, the stored pair first", () => {
    const [one, two] = [new ObjectId(), new ObjectId()];
    const mapping = {
      questionId: "team",
      customFieldId: new ObjectId(),
      options: [
        { optionId: "a", fieldOptionId: one },
        { optionId: "d", fieldOptionId: two },
      ],
    };
    const now = definition([option("c", "C", ["b", "a"])]);
    const [aliased] = aliasedMappings([mapping], now, null);
    expect(aliased?.options.map((pair) => pair.optionId)).toEqual([
      "a",
      "d",
      "c",
      "b",
    ]);
    expect(aliased?.options[2]?.fieldOptionId).toBe(one);
  });
});
