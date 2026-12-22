import { describe, expect, test } from "bun:test";
import { MAX_SEARCH_WORDS, wordsFilter } from "./search-words";

// Whether `text` matches the query as a Mongo `$and` of `$or` would.
function matches(query: string, text: string) {
  const filter = wordsFilter(query, ["name"]);
  if (!filter) return true;
  const clauses = filter["$and"] as { $or: { name: RegExp }[] }[];
  return clauses.every((c) => c.$or.some((f) => f.name.test(text)));
}

describe("search words", () => {
  test("matches inside a word", () => {
    expect(matches("artin", "Martin")).toBe(true);
    expect(matches("zzz", "Martin")).toBe(false);
  });

  test("matches the words in any order", () => {
    expect(matches("dupont marie", "Marie Dupont")).toBe(true);
    expect(matches("dupont paul", "Marie Dupont")).toBe(false);
  });

  test("ignores accents and case, both ways", () => {
    expect(matches("eleve", "élève")).toBe(true);
    expect(matches("élève", "eleve")).toBe(true);
    expect(matches("ÉLÈVE", "Eleve")).toBe(true);
    expect(matches("garcon", "garçon")).toBe(true);
  });

  test("ignores stacked accents and barred letters", () => {
    expect(matches("nguyen", "Nguyễn")).toBe(true);
    expect(matches("duc", "Đức")).toBe(true);
  });

  test("escapes metacharacters and never anchors", () => {
    expect(matches("a+c", "abc")).toBe(false);
    expect(matches("a.c", "abc")).toBe(false);
    expect(matches("(", "a(b")).toBe(true);
    const clauses = wordsFilter("abc", ["name"])?.["$and"] as {
      $or: { name: RegExp }[];
    }[];
    expect(clauses[0]?.$or[0]?.name.source.startsWith("^")).toBe(false);
  });

  test("keeps at most four words, none for a blank text", () => {
    const clauses = wordsFilter("a b c d e f", ["name"])?.["$and"] as unknown[];
    expect(clauses).toHaveLength(MAX_SEARCH_WORDS);
    expect(wordsFilter("   ", ["name"])).toBeNull();
  });
});
