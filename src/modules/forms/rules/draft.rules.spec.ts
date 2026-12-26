import { describe, expect, test } from "bun:test";
import { toDefinition } from "./draft.rules";

describe("toDefinition", () => {
  test("trims, drops blank texts and fills the defaults", () => {
    const { definition, issues } = toDefinition({
      title: [
        { language: "en", label: " Hello " },
        { language: "fr", label: "  " },
      ],
      groups: [
        {
          id: "main",
          fields: [
            {
              id: "env",
              source: "custom",
              hostKey: "  ",
              kind: "singleChoice",
              options: [{ id: "a", label: " A " }],
            },
          ],
        },
      ],
    });
    expect(issues).toEqual([]);
    expect(definition.title).toEqual([{ language: "en", label: "Hello" }]);
    expect(definition.groups[0]?.fields[0]).toMatchObject({
      hostKey: null,
      required: false,
      kind: "singleChoice",
      options: [{ id: "a", label: "A", colour: "#6b7280" }],
    });
  });

  test("keeps a width, and reads a missing one as auto", () => {
    const { definition } = toDefinition({
      title: [],
      groups: [
        {
          id: "main",
          fields: [
            { id: "a", source: "title", width: "twoThirds" },
            { id: "b", source: "email" },
          ],
        },
      ],
    });
    const widths = definition.groups[0]?.fields.map(({ width }) => width);
    expect(widths).toEqual(["twoThirds", "auto"]);
  });

  test("reports a language given twice", () => {
    const { issues } = toDefinition({
      title: [
        { language: "en", label: "a" },
        { language: "en", label: "b" },
      ],
      groups: [],
    });
    expect(issues).toEqual([{ path: "title", code: "forms.errors.duplicate" }]);
  });
});

describe("codes and conditions of a saved draft", () => {
  const input = (question: Record<string, unknown>) => ({
    title: [],
    groups: [
      {
        id: "main",
        fields: [{ id: "a", source: "custom" as const, ...question }],
      },
    ],
  });
  const stored = toDefinition(
    input({
      kind: "text",
      code: "kept",
      condition: {
        match: "all",
        rules: [{ question: "type", operator: "in", values: ["bug"] }],
      },
    }),
  ).definition;
  const saved = (question: Record<string, unknown>) =>
    toDefinition(input({ kind: "text", ...question }), undefined, { stored })
      .definition.groups[0]?.fields[0];

  test("what an older client leaves out is kept", () => {
    expect(saved({})).toMatchObject({
      code: "kept",
      condition: stored.groups[0]?.fields[0]?.condition,
    });
    expect(saved({ types: ["bug"] })?.condition?.rules).toHaveLength(1);
  });

  test("null or changed types replace the condition", () => {
    expect(saved({ condition: null })?.condition).toBeNull();
    expect(saved({ types: [] })?.condition).toBeNull();
    expect(saved({ types: ["question"] })?.condition?.rules[0]?.values).toEqual(
      ["question"],
    );
  });
});
