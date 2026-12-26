import { describe, expect, test } from "bun:test";
import { presetDefinition } from "./presets.rules";
import { differs, without } from "./version.rules";

describe("versions", () => {
  test("a draft differs from the version once it changes", () => {
    const draft = presetDefinition("bug", "en");
    expect(differs(draft, structuredClone(draft))).toBe(false);
    expect(differs({ ...draft, title: [] }, draft)).toBe(true);
  });

  test("takes the listed texts out of a definition", () => {
    const draft = presetDefinition("bug", "en");
    const bare = without(draft, [{ path: "title", language: "en" }]);
    expect(bare.title.map((text) => text.language)).not.toContain("en");
    expect(draft.title.map((text) => text.language)).toContain("en");
  });
});
