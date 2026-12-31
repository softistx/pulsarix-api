import { describe, expect, test } from "bun:test";
import type { FormDefinition } from "../models";
import { conditionProblems } from "./condition-checks.rules";
import { textSlots } from "./paths.rules";
import { publicationIssues } from "./publication.rules";
import { differs, without } from "./version.rules";

// How the rules that walk a definition read its blocks.

const en = (label: string) => [{ language: "en", label }];

const field = {
  id: "a",
  code: "a",
  source: "custom",
  kind: "text",
  labels: en("A"),
  helps: [],
  options: [],
  choices: [],
  optionLabels: [],
  condition: null,
  span: null,
  newLine: false,
} as never;

const definition = (
  blocks?: FormDefinition["groups"][number]["blocks"],
): FormDefinition => ({
  title: en("T"),
  intro: [],
  thanks: [],
  groups: [
    {
      id: "g",
      title: [],
      help: [],
      condition: null,
      columns: 2,
      mixedWidths: false,
      fields: [field],
      ...(blocks && { blocks, order: [...blocks.map((b) => b.id), "a"] }),
    },
  ],
});

const text = (label: string) => ({
  id: "x",
  kind: "text" as const,
  tone: null,
  texts: en(label),
  condition: null,
});

describe("the texts of blocks", () => {
  test("have their path, and leave with the automatic texts", () => {
    const shown = definition([text("Note")]);
    expect(textSlots(shown).at(-1)?.path).toBe("groups[#g].blocks[#x].texts");
    const path = "groups[#g].blocks[#x].texts";
    const rest = without(shown, [{ path, language: "en" } as never]);
    expect(rest.groups[0]?.blocks?.[0]?.texts).toEqual([]);
  });

  test("are required at publication, but on a separator", () => {
    const empty = { ...text("x"), texts: [] };
    expect(publicationIssues(definition([empty]), "en")).toContainEqual(
      expect.objectContaining({ path: "blocks.x.texts" }),
    );
    const rule = { ...empty, kind: "separator" as const };
    expect(publicationIssues(definition([rule]), "en")).toEqual([]);
  });
});

describe("a version published before blocks", () => {
  test("is the same as the draft that lists none", () => {
    const old = definition();
    const draft = definition([]);
    draft.groups[0] = { ...draft.groups[0], order: ["a"] } as never;
    expect(differs(draft, old)).toBe(false);
    expect(differs(definition([text("Note")]), old)).toBe(true);
  });
});

describe("the condition of a block", () => {
  test("reads only the questions above it", () => {
    const rules = [{ question: "a", operator: "filled" as const, values: [] }];
    const block = { ...text("x"), condition: { match: "all" as const, rules } };
    expect(conditionProblems(definition([block]))).toEqual([
      {
        groupId: null,
        fieldId: null,
        blockId: "x",
        rule: 0,
        reason: "lowerQuestion",
      },
    ]);
  });
});
