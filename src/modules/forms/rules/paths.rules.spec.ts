import { describe, expect, test } from "bun:test";
import type { FormDefinition } from "../models";
import { textSlots } from "./paths.rules";
import { presetDefinition } from "./presets.rules";

describe("text paths", () => {
  test("name each list by ids, not by position", () => {
    const definition = presetDefinition("minimal", "en");
    const paths = textSlots(definition).map((slot) => slot.path);
    const [group] = definition.groups;
    const [field] = group?.fields ?? [];
    expect(paths.slice(0, 3)).toEqual(["title", "intro", "thanks"]);
    expect(paths).toContain(`groups[#${group?.id}].title`);
    expect(paths).toContain(
      `groups[#${group?.id}].fields[#${field?.id}].labels`,
    );
    expect(new Set(paths).size).toBe(paths.length);
  });

  test("name a choice under its field", () => {
    const definition = {
      title: [],
      intro: [],
      thanks: [],
      groups: [
        {
          id: "g",
          title: [],
          help: [],
          fields: [
            {
              id: "f",
              labels: [],
              helps: [],
              choices: [{ id: "bug", labels: [] }],
              optionLabels: [{ id: "o", labels: [] }],
            },
          ],
        },
      ],
    } as unknown as FormDefinition;
    const paths = textSlots(definition).map((slot) => slot.path);
    expect(paths).toContain("groups[#g].fields[#f].choices[#bug].labels");
    expect(paths).toContain("groups[#g].fields[#f].optionLabels[#o].labels");
  });
});
