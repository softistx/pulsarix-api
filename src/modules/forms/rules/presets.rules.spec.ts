import { describe, expect, test } from "bun:test";
import { PRESETS, presetDefinition } from "./presets.rules";
import { publicationIssues } from "./publication.rules";
import { structureIssues } from "./structure.rules";

describe("presets", () => {
  test("each one can be saved and published in both languages", () => {
    for (const preset of PRESETS) {
      for (const language of ["en", "fr"] as const) {
        const definition = presetDefinition(preset, language);
        expect(structureIssues(definition)).toEqual([]);
        expect(publicationIssues(definition, language)).toEqual([]);
      }
    }
  });

  test("gives a copy every time", () => {
    const first = presetDefinition("minimal", "en");
    first.title.length = 0;
    expect(presetDefinition("minimal", "en").title).not.toEqual([]);
  });
});
