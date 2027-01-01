import { describe, expect, test } from "bun:test";
import { presetDefinition } from "./presets.rules";
import { differs, without } from "./version.rules";

describe("versions", () => {
  test("a draft differs from the version once it changes", () => {
    const draft = presetDefinition("bug", "en");
    expect(differs(draft, structuredClone(draft))).toBe(false);
    expect(differs({ ...draft, title: [] }, draft)).toBe(true);
  });

  test("the grid of a draft is not a change to a version older than it", () => {
    const draft = presetDefinition("bug", "en");
    const older = {
      ...draft,
      groups: draft.groups.map((group) => ({
        ...group,
        columns: null,
        fields: group.fields.map((field) => ({ ...field, span: null })),
      })),
    };
    expect(differs(draft, older)).toBe(false);
    const wider = draft.groups.map((group) => ({ ...group, columns: 4 }));
    expect(differs({ ...draft, groups: wider }, older)).toBe(true);
  });

  test("takes the listed texts out of a definition", () => {
    const draft = presetDefinition("bug", "en");
    const bare = without(draft, [{ path: "title", language: "en" }]);
    expect(bare.title.map((text) => text.language)).not.toContain("en");
    expect(draft.title.map((text) => text.language)).toContain("en");
  });
});
