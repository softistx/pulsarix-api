import { describe, expect, test } from "bun:test";
import { toDefinition } from "./draft.rules";

describe("toDefinition", () => {
  test("trims, drops blank texts and fills the defaults", () => {
    const { definition, issues } = toDefinition({
      title: [
        { language: "EN", label: " Hello " },
        { language: "FR", label: "  " },
      ],
      groups: [
        {
          id: "main",
          fields: [
            {
              id: "env",
              source: "custom",
              customFieldId: "ABCDEF",
              hostKey: "  ",
              newField: {
                kind: "singleChoice",
                options: [{ id: "a", label: " A " }],
              },
            },
          ],
        },
      ],
    });
    expect(issues).toEqual([]);
    expect(definition.title).toEqual([{ language: "en", label: "Hello" }]);
    expect(definition.groups[0]?.fields[0]).toMatchObject({
      customFieldId: "abcdef",
      hostKey: null,
      required: false,
      newField: {
        name: null,
        options: [{ id: "a", label: "A", colour: "#6b7280" }],
      },
    });
  });

  test("reports a language given twice", () => {
    const { issues } = toDefinition({
      title: [
        { language: "EN", label: "a" },
        { language: "EN", label: "b" },
      ],
      groups: [],
    });
    expect(issues).toEqual([{ path: "title", code: "forms.errors.duplicate" }]);
  });
});
