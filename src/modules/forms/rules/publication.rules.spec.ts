import { describe, expect, test } from "bun:test";
import { group, predefined } from "./preset-fields.rules";
import { presetDefinition } from "./presets.rules";
import { publicationIssues, textIn } from "./publication.rules";

describe("publicationIssues", () => {
  test("asks for the main language only", () => {
    const only = [{ language: "fr" as const, label: "Titre" }];
    const helps = [{ language: "en" as const, label: "Help" }];
    const form = {
      title: only,
      intro: [],
      thanks: [],
      groups: [group("main", [predefined("title", { labels: only, helps })])],
    };
    expect(textIn(only, "fr")).toBe("Titre");
    expect(publicationIssues(form, "fr").map((i) => i.path)).toEqual([
      "fields.title.helps",
    ]);
    expect(publicationIssues(form, "en").map((i) => i.path)).toEqual([
      "title",
      "fields.title.labels",
    ]);
  });

  test("a limit by type needs a shown type field", () => {
    const form = presetDefinition("bug", "en");
    expect(publicationIssues(form, "en")).toEqual([]);
    for (const field of form.groups.flatMap((g) => g.fields)) {
      if (field.source === "type") field.hidden = true;
    }
    expect(publicationIssues(form, "en").map((i) => i.path)).toEqual([
      "fields.impact.types",
      "groups.reproduce.types",
    ]);
  });
});
