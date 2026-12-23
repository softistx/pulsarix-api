import { describe, expect, test } from "bun:test";
import { automatic, definitionOf, formOf } from "./translation-fixtures";
import { awaitsTranslation } from "./translation-job.rules";
import { withoutFailures, withResults } from "./translation-results.rules";
import { sourceHash } from "./translation-state.rules";
import { translationsOf } from "./translations.rules";

const result = (source: string, text = "Auto") => ({
  path: "title",
  language: "fr",
  text,
  sourceHash: sourceHash(source),
});

describe("a translator's answers", () => {
  test("stored unreviewed; the same one again stays reviewed", () => {
    const form = formOf(definitionOf("Hi"));
    const first = withResults(form, [], [result("Hi")]);
    expect(first.count.stored).toBe(1);
    expect(first.entries[0]).toMatchObject({ text: "Auto", reviewed: false });
    const reviewed = [automatic("Hi", { reviewed: true })];
    const again = withResults(form, reviewed, [result("Hi")]);
    expect(again.entries[0]?.reviewed).toBe(true);
    const other = withResults(form, reviewed, [result("Hi", "Other")]);
    expect(other.entries[0]?.reviewed).toBe(false);
  });

  test("never overwrites a person: a proposal instead", () => {
    const form = formOf(definitionOf("Hi", "Salut"));
    const { entries, count } = withResults(form, [], [result("Hi")]);
    expect(count.proposed).toBe(1);
    expect(entries[0]).toMatchObject({
      text: null,
      proposal: { text: "Auto" },
    });
  });

  test("confirms a person's text the answer agrees with", () => {
    // Written against an older title: to review.
    const humanSources = [
      { path: "title", language: "fr", sourceHash: sourceHash("Hello") },
    ];
    const form = formOf(definitionOf("Hi", "OK"), { humanSources });
    const stale = automatic("Hello", {
      text: null,
      proposal: { text: "Vieux", sourceHash: sourceHash("Hello") },
    });
    const { entries, count } = withResults(
      form,
      [stale],
      [result("Hi", " OK\n")],
    );
    expect(count).toMatchObject({ confirmed: 1, proposed: 0, dropped: 0 });
    expect(entries[0]).toMatchObject({
      text: null,
      confirmed: sourceHash("Hi"),
      proposal: null,
      failure: null,
    });
    const [row] = translationsOf(form, entries);
    expect(row).toMatchObject({ state: "current", text: "OK", reviewed: true });
    expect(row && awaitsTranslation(row)).toBe(false);
  });

  test("drops what was made from another source, a blank and an unlisted language", () => {
    const form = formOf(definitionOf("Hi"));
    const { entries, count } = withResults(
      form,
      [],
      [result("Old"), result("Hi", "  "), { ...result("Hi"), language: "es" }],
    );
    expect(entries).toEqual([]);
    expect(count.dropped).toBe(3);
  });

  test("records a failure beside the text there is", () => {
    const form = formOf(definitionOf("Hi"));
    const { text: _, ...row } = result("Hi");
    const { entries, count } = withResults(
      form,
      [automatic("Hi")],
      [],
      [{ ...row, reason: "too-long" }],
    );
    expect(count.failed).toBe(1);
    expect(entries[0]).toMatchObject({
      text: "Auto",
      failure: { reason: "too-long" },
    });
  });
});

describe("withoutFailures", () => {
  const failure = { reason: "too-long", sourceHash: "h" };
  const entry = (language: string) => ({
    path: "title",
    language,
    sourceHash: "h",
    text: null,
    reviewed: false,
    proposal: null,
    confirmed: null,
    failure,
  });

  test("forgets one language's failures, or every one", () => {
    const entries = [entry("fr"), entry("de")];
    expect(
      withoutFailures(entries, "fr").map((found) => found.failure),
    ).toEqual([null, failure]);
    expect(
      withoutFailures(entries, null).map((found) => found.failure),
    ).toEqual([null, null]);
  });
});
