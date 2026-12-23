import { describe, expect, test } from "bun:test";
import {
  askedKey,
  awaitsTranslation,
  BATCH_SIZE,
} from "./translation-job.rules";
import type { Translation } from "./translations.rules";

const row = (over: Partial<Translation>): Translation => ({
  path: "title",
  language: "fr",
  state: "missing",
  text: null,
  proposal: null,
  reviewed: false,
  failure: null,
  ...over,
});

describe("what a job asks for", () => {
  test("missing and outdated texts, and a person's text without a proposal", () => {
    expect(awaitsTranslation(row({}))).toBe(true);
    expect(awaitsTranslation(row({ state: "outdated" }))).toBe(true);
    expect(awaitsTranslation(row({ state: "to-review" }))).toBe(true);
    expect(
      awaitsTranslation(row({ state: "to-review", proposal: "Titre" })),
    ).toBe(false);
    expect(awaitsTranslation(row({ state: "current" }))).toBe(false);
    expect(awaitsTranslation(row({ failure: "too-long" }))).toBe(false);
  });

  test("tells a text apart by its language, path and source", () => {
    expect(askedKey("fr", "title", "a")).not.toBe(askedKey("fr", "title", "b"));
    expect(BATCH_SIZE).toBe(20);
  });
});
