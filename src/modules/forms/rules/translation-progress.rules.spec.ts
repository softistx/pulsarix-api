import { describe, expect, test } from "bun:test";
import { progressOf } from "./translation-progress.rules";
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

describe("the translation progress", () => {
  test("counts per language what is done and what failed", () => {
    const rows = [
      row({ state: "current" }),
      row({ state: "to-review", proposal: "Titre" }),
      row({ failure: "too-long" }),
      row({ state: "outdated" }),
    ];
    expect(progressOf(["fr", "de"], rows)).toEqual([
      { language: "fr", done: 2, total: 4, failed: 1 },
      { language: "de", done: 0, total: 0, failed: 0 },
    ]);
  });
});
