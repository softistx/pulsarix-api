import { describe, expect, test } from "bun:test";
import type { FormDefinition } from "../models";
import { fillMain, languagesNamed } from "./texts.rules";

const definition = (): FormDefinition => ({
  title: [
    { language: "en", label: "Title" },
    { language: "fr", label: "Titre" },
  ],
  intro: [],
  thanks: [{ language: "es", label: "Gracias" }],
  groups: [],
});

describe("a definition's texts", () => {
  test("names the languages it holds", () => {
    expect([...languagesNamed(definition())].sort()).toEqual([
      "en",
      "es",
      "fr",
    ]);
  });
  test("fills the main language by the chain, where there is text", () => {
    const filled = fillMain(definition(), "fr-CA");
    expect(filled.title.at(-1)).toEqual({ language: "fr-CA", label: "Titre" });
    expect(filled.intro).toEqual([]);
  });
});
