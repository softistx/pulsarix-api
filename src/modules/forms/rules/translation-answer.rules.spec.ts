import { describe, expect, test } from "bun:test";
import { outcomesOf, requestOf } from "./translation-answer.rules";
import type { Batch } from "./translation-job.rules";

const batch: Batch = {
  from: "en",
  to: "fr",
  texts: ["a", "b", "c"].map((path) => ({
    path,
    sourceHash: path,
    text: path,
  })),
};

describe("a call to the translator", () => {
  test("sends texts under positions", () => {
    expect(requestOf(batch, []).texts.map(({ id }) => id)).toEqual([
      "0",
      "1",
      "2",
    ]);
  });

  test("counts a text left out or empty as failed", () => {
    expect(
      outcomesOf(batch, {
        translations: [
          { id: "0", text: " un " },
          { id: "1", text: "  " },
        ],
        failures: [{ id: "1", reason: "empty" }],
      }),
    ).toEqual({
      results: [{ path: "a", language: "fr", sourceHash: "a", text: "un" }],
      failures: [
        { path: "b", language: "fr", sourceHash: "b", reason: "empty" },
        { path: "c", language: "fr", sourceHash: "c", reason: "no-answer" },
      ],
    });
  });
});
