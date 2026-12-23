import { describe, expect, test } from "bun:test";
import { automatic, definitionOf, formOf } from "./translation-fixtures";
import { sourceHash } from "./translation-state.rules";
import {
  humanSourcesAfter,
  prunedEntries,
  renamed,
  reviewedIn,
} from "./translation-writes.rules";

const recorded = (source: string) => [
  { path: "title", language: "fr", sourceHash: sourceHash(source) },
];

describe("what a write leaves beside the draft", () => {
  test("an untouched person's text keeps its source, a changed one takes today's", () => {
    const before = formOf(definitionOf("Hi", "Salut"));
    expect(humanSourcesAfter(before, definitionOf("Hello", "Salut"))).toEqual(
      recorded("Hi"),
    );
    expect(humanSourcesAfter(before, definitionOf("Hello", "Bonjour"))).toEqual(
      recorded("Hello"),
    );
  });

  test("a person's text replaces the automatic entry, a gone path drops it", () => {
    const entry = automatic("Hi");
    const bare = definitionOf("Hi");
    const prune = (after: ReturnType<typeof formOf>) =>
      prunedEntries([entry], bare, after);
    expect(prune(formOf(bare))).toEqual([entry]);
    expect(prune(formOf(definitionOf("Hi", "Salut")))).toEqual([]);
    expect(prune(formOf({ ...bare, title: [] }))).toEqual([]);
    expect(prune(formOf(bare, { languages: ["en"] }))).toEqual([]);
  });

  test("a proposal stays until the person's text changes", () => {
    const entry = automatic("Hi", {
      text: null,
      proposal: { text: "P", sourceHash: sourceHash("Hi") },
    });
    const before = definitionOf("Hi", "Salut");
    expect(prunedEntries([entry], before, formOf(before))).toEqual([entry]);
    const changed = formOf(definitionOf("Hi", "Bonjour"));
    expect(prunedEntries([entry], before, changed)).toEqual([]);
  });

  test("reviewing accepts the language's texts against today's source", () => {
    const entry = automatic("Old");
    const after = reviewedIn(formOf(definitionOf("Hi")), [entry], "fr");
    expect(after.entries[0]).toMatchObject({
      reviewed: true,
      sourceHash: sourceHash("Hi"),
    });
    const human = formOf(definitionOf("Hi", "Salut"), {
      humanSources: recorded("Old"),
    });
    expect(reviewedIn(human, [], "fr").humanSources).toEqual(recorded("Hi"));
  });

  test("follows a renamed path", () => {
    const renames = new Map([["a", "b"]]);
    expect(renamed([{ path: "a" }, { path: "c" }], renames)).toEqual([
      { path: "b" },
      { path: "c" },
    ]);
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

  test("a review keeps it and leaves the person's record as it was", () => {
    const review = reviewedIn(form, [confirmed], "fr");
    expect(review).toEqual({ entries: [confirmed], humanSources: written });
  });

  test("goes when the person changes or removes the text", () => {
    const after = (french?: string) =>
      prunedEntries([confirmed], form.draft, {
        ...form,
        draft: definitionOf("Hi", french),
      });
    expect(after("OK")).toEqual([confirmed]);
    expect(after("D'accord")).toEqual([]);
    expect(after()).toEqual([]);
  });
});
