import { describe, expect, test } from "bun:test";
import { automatic, definitionOf, formOf } from "./translation-fixtures";
import { withoutFailures, withResults } from "./translation-results.rules";
import { sourceHash } from "./translation-state.rules";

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
