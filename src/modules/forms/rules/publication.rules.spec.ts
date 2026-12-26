import { describe, expect, test } from "bun:test";
import { custom, group, predefined } from "./preset-fields.rules";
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

  test("a custom question says what it is answered with", () => {
    const labels = [{ language: "en" as const, label: "Team" }];
    const title = predefined("title", { labels });
    const form = {
      title: labels,
      intro: [],
      thanks: [],
      groups: [
        group("main", [
          title,
          custom("none", labels, { kind: null }),
          custom("empty", labels, { kind: "multiChoice" }),
        ]),
      ],
    };
    expect(publicationIssues(form, "en").map((i) => i.path)).toEqual([
      "fields.none.kind",
      "fields.empty.options",
    ]);
  });

  test("a limit by type needs a shown type field", () => {
    const form = presetDefinition("bug", "en");
    expect(publicationIssues(form, "en")).toEqual([]);
    for (const field of form.groups.flatMap((g) => g.fields)) {
      if (field.source === "type") field.hidden = true;
    }
    expect(publicationIssues(form, "en").map((i) => i.path)).toEqual([
      "fields.impact.condition",
      "groups.reproduce.condition",
    ]);
  });
});
