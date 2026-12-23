import { afterAll, describe, expect, test } from "bun:test";
import { setOverrides } from "../../../i18n/overrides";
import { ship, shippedLanguages } from "../../../i18n/shipped";
import { presetNames, presetText, typeChoices } from "./preset-texts.rules";

const before = shippedLanguages();

afterAll(() => {
  setOverrides([]);
  ship(before);
});

describe("presetText", () => {
  test("is the code's English and French", () => {
    expect(presetNames("idea")).toEqual([
      { language: "en", label: "Idea" },
      { language: "fr", label: "Idée" },
    ]);
    expect(typeChoices().map(({ id }) => id)).toEqual([
      "bug",
      "question",
      "suggestion",
    ]);
  });

  test("adds a shipped language the database words, its variant served by the base", () => {
    setOverrides([
      { scope: "api", key: "preset.label.title", texts: { pt: "Resumo" } },
    ]);
    ship([
      ...before,
      { code: "pt-BR", labels: { en: "Portuguese" } },
      { code: "de", labels: { en: "German" } },
    ]);
    expect(presetText("label.title")).toContainEqual({
      language: "pt-BR",
      label: "Resumo",
    });
    expect(presetText("label.title").map((one) => one.language)).not.toContain(
      "de",
    );
  });
});
