import { describe, expect, test } from "bun:test";
import { chainOf, pick, textFor } from "./chain";

describe("chainOf", () => {
  test("drops subtags, keeps the order of the tags, ends in English", () => {
    expect(chainOf("zh-Hant-TW", "fr")).toEqual([
      "zh-Hant-TW",
      "zh-Hant",
      "zh",
      "fr",
      "en",
    ]);
    expect(chainOf(null, undefined)).toEqual(["en"]);
  });

  test("pick answers the base language, else English", () => {
    const by = { en: "Hello", fr: "Bonjour" };
    expect(pick(by, "fr-CA")).toBe("Bonjour");
    expect(pick(by, "es")).toBe("Hello");
    expect(pick(by, "constructor")).toBe("Hello");
  });

  test("textFor follows asked, then main, then English", () => {
    const texts = [
      { language: "en", label: "Title" },
      { language: "es", label: "Título" },
    ];
    expect(textFor(texts, "es-MX")).toBe("Título");
    expect(textFor(texts, "de", "es")).toBe("Título");
    expect(textFor(texts, "de", "fr")).toBe("Title");
    expect(textFor([], "de")).toBeUndefined();
  });
});
