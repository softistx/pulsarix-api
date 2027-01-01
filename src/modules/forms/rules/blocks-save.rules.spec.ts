import { describe, expect, test } from "bun:test";
import type { FormDefinition } from "../models";
import {
  type DefinitionInput,
  type GroupInput,
  toDefinition,
} from "./draft.rules";
import { griddedDefinition } from "./grid-conversion.rules";
import { structureIssues } from "./structure.rules";

const question = (id: string) => ({
  id,
  source: "custom" as const,
  kind: "text" as const,
  labels: [{ language: "en", label: id }],
});

const note = {
  id: "note",
  kind: "callout" as const,
  texts: [{ language: "en", label: " **Read** " }],
  condition: {
    match: "all" as const,
    rules: [{ question: "a", operator: "filled" as const }],
  },
};

const input = (...groups: GroupInput[]): DefinitionInput => ({
  title: [],
  groups,
});

const group = (id: string, ids: string[], more: Partial<GroupInput> = {}) => ({
  id,
  fields: ids.map(question),
  ...more,
});

const save = (sent: DefinitionInput, stored?: FormDefinition) =>
  toDefinition(sent, undefined, stored ? { stored } : {});

const stored = save(
  input(
    group("g", ["a", "b"], { blocks: [note], order: ["a", "note", "b"] }),
    group("h", ["c"]),
  ),
).definition;

const shape = (definition: FormDefinition) =>
  definition.groups.map(({ order, blocks }) => [
    order,
    blocks?.map(({ id }) => id),
  ]);

describe("a save with blocks", () => {
  test("keeps them in their order, a callout being info by default", () => {
    expect(shape(stored)).toEqual([
      [["a", "note", "b"], ["note"]],
      [["c"], []],
    ]);
    expect(stored.groups[0]?.blocks?.[0]).toMatchObject({
      tone: "info",
      texts: [{ language: "en", label: "**Read**" }],
      condition: { match: "all", rules: [{ question: "a", values: [] }] },
    });
  });

  test("keeps the saved tone when a callout comes without one", () => {
    const warned = save(
      input(
        group("g", [], {
          blocks: [{ id: "note", kind: "callout", tone: "warning" }],
          order: ["note"],
        }),
      ),
    ).definition;
    const again = save(
      input(group("g", [], { blocks: [{ id: "note", kind: "callout" }] })),
      warned,
    ).definition;
    expect(again.groups[0]?.blocks?.[0]?.tone).toBe("warning");
  });
});

describe("a save from an older client, with neither blocks nor order", () => {
  test("keeps the blocks and their conditions among the new questions", () => {
    const { definition, issues } = save(
      input(group("g", ["new", "a", "b"]), group("h", ["c"])),
      stored,
    );
    expect(issues).toEqual([]);
    // Only what these bare questions lack: no order or block issue.
    expect(structureIssues(definition).map(({ code }) => code)).toEqual([
      "forms.errors.title-field",
    ]);
    expect(shape(definition)[0]).toEqual([["new", "a", "note", "b"], ["note"]]);
    expect(definition.groups[0]?.blocks).toEqual(stored.groups[0]?.blocks);
  });

  test("a question moved to another group leaves the block in its own", () => {
    const { definition } = save(
      input(group("g", ["a"]), group("h", ["c", "b"])),
      stored,
    );
    expect(shape(definition)).toEqual([
      [["a", "note"], ["note"]],
      [["c", "b"], []],
    ]);
  });

  test("a removed group takes its blocks with it", () => {
    const { definition } = save(input(group("h", ["c", "a"])), stored);
    expect(shape(definition)).toEqual([[["c", "a"], []]]);
  });

  test("a group of blocks only stays one", () => {
    const { definition } = save(input(group("g", [])), stored);
    expect(shape(definition)).toEqual([[["note"], ["note"]]]);
  });
});

describe("a save that names blocks", () => {
  test("an empty list removes them", () => {
    const { definition } = save(
      input(group("g", ["a", "b"], { blocks: [] })),
      stored,
    );
    expect(shape(definition)).toEqual([[["a", "b"], []]]);
  });

  test("without an order, a new block goes last", () => {
    const { definition } = save(
      input(
        group("g", ["a", "b"], {
          blocks: [note, { id: "end", kind: "separator" }],
        }),
      ),
      stored,
    );
    expect(shape(definition)[0]?.[0]).toEqual(["a", "note", "b", "end"]);
  });

  test("a condition cannot read a block", () => {
    const rules = [{ question: "note", operator: "filled" as const }];
    const b = { ...question("b"), condition: { match: "all" as const, rules } };
    const { issues } = save(
      input({
        id: "g",
        fields: [question("a"), b],
        blocks: [note],
        order: ["note", "a", "b"],
      }),
    );
    expect(issues.map(({ path, code }) => [path, code])).toContainEqual([
      "fields.b.condition.rules.0",
      "forms.errors.condition-block",
    ]);
  });

  test("refuses the 21st block of a form", () => {
    const blocks = Array.from({ length: 21 }, (_, n) => ({
      id: `b${n}`,
      kind: "separator" as const,
    }));
    const { definition } = save(
      input(group("g", [], { blocks, order: blocks.map(({ id }) => id) })),
    );
    expect(structureIssues(definition)).toContainEqual(
      expect.objectContaining({ path: "blocks" }),
    );
    expect(griddedDefinition(definition).groups[0]?.blocks).toHaveLength(21);
  });
});
