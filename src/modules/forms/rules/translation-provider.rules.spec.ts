import { describe, expect, test } from "bun:test";
import {
  batchesOf,
  callsOf,
  estimateOf,
  glossaryOf,
  pathOf,
  reasonOf,
} from "./translation-provider.rules";

const request = (
  texts: string[],
  glossary: { term: string; translation: string | null }[] = [],
) => ({
  from: "en",
  to: "fr",
  texts: texts.map((text, index) => ({ id: String(index), text })),
  glossary,
});

describe("the provider's rules", () => {
  test("counts the batches the texts may make", () => {
    expect(batchesOf(request(["a"]))).toBe(1);
    expect(batchesOf(request(Array(3).fill("x".repeat(3000))))).toBe(3);
    expect(batchesOf(request(Array(45).fill("a")))).toBe(3);
    expect(callsOf(request(["a"]))).toBe(4);
  });

  test("bounds every call, input and output", () => {
    const small = estimateOf(request(["Hello"]));
    // At least the output allowed to each of the calls.
    expect(small).toBeGreaterThan(4 * (1024 + 5 + 40 + 2000));
    expect(
      estimateOf(request(["Hello"], [{ term: "Hello", translation: null }])),
    ).toBeGreaterThan(small);
    expect(estimateOf(request(["é".repeat(500)]))).toBeGreaterThan(
      estimateOf(request(["e".repeat(500)])),
    );
  });

  test("maps the glossary to the target language", () => {
    const glossary = [
      { term: "Acme", translation: null },
      { term: "board", translation: "tableau" },
    ];
    expect(glossaryOf(request(["a"], glossary))).toEqual([
      { term: "Acme", keep: true },
      { term: "board", translations: { fr: "tableau" } },
    ]);
  });

  test("names a text and why it failed", () => {
    expect(pathOf("3")).toBe("texts[#3].text");
    expect(reasonOf({ reason: "placeholder" })).toBe("placeholder");
    expect(reasonOf({ reason: "error", code: "RATE_LIMITED" })).toBe(
      "RATE_LIMITED",
    );
    expect(reasonOf({ reason: "error" })).toBe("error");
  });
});
