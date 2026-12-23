import { describe, expect, test } from "bun:test";
import { automatic, definitionOf, formOf } from "./translation-fixtures";
import { sourceHash } from "./translation-state.rules";
import {
  translationSummary,
  translationsOf,
  withAutomatic,
} from "./translations.rules";

describe("a form's translations", () => {
  test("one row a text and language, the person's before the automatic", () => {
    const missing = translationsOf(formOf(definitionOf("Hi")), []);
    expect(missing).toEqual([
      {
        path: "title",
        language: "fr",
        state: "missing",
        text: null,
        proposal: null,
        reviewed: false,
        failure: null,
      },
    ]);
    const human = formOf(definitionOf("Hi", "Salut"));
    expect(translationsOf(human, [])[0]).toMatchObject({
      state: "current",
      text: "Salut",
      reviewed: true,
    });
  });

  test("a proposal or a failure made from another source is not shown", () => {
    const stale = sourceHash("Old");
    const entry = automatic("Hi", {
      proposal: { text: "P", sourceHash: stale },
      failure: { reason: "empty", sourceHash: stale },
    });
    const [row] = translationsOf(formOf(definitionOf("Hi")), [entry]);
    expect(row).toMatchObject({ proposal: null, failure: null });
  });

  test("publishes a reviewed, current automatic text only", () => {
    const form = formOf(definitionOf("Hi"));
    const titles = (entry: ReturnType<typeof automatic>) =>
      withAutomatic(form, [entry]).definition.title.length;
    expect(titles(automatic("Hi"))).toBe(1);
    expect(titles(automatic("Old", { reviewed: true }))).toBe(1);
    expect(titles(automatic("Hi", { reviewed: true }))).toBe(2);
    expect(form.draft.title).toHaveLength(1);
  });

  test("sums up what a publication shows and what waits", () => {
    const form = formOf(definitionOf("Hi"));
    expect(translationSummary(form, [automatic("Hi")])).toEqual({
      complete: [],
      unreviewed: ["fr"],
    });
    expect(
      translationSummary(form, [automatic("Hi", { reviewed: true })]),
    ).toEqual({ complete: ["fr"], unreviewed: [] });
    expect(translationSummary(form, [])).toEqual({
      complete: [],
      unreviewed: [],
    });
  });
});

describe("a text the translator confirmed", () => {
  const written = [
    { path: "title", language: "fr", sourceHash: sourceHash("Hello") },
  ];
  const form = formOf(definitionOf("Hi", "OK"), { humanSources: written });
  const confirmed = automatic("Hi", {
    text: null,
    confirmed: sourceHash("Hi"),
  });

  test("is current and reviewed until the source changes again", () => {
    expect(translationSummary(form, [confirmed])).toEqual({
      complete: ["fr"],
      unreviewed: [],
    });
    const changed = { ...form, draft: definitionOf("Hey", "OK") };
    expect(translationsOf(changed, [confirmed])[0]?.state).toBe("to-review");
    expect(translationSummary(changed, [confirmed]).unreviewed).toEqual(["fr"]);
  });
});
