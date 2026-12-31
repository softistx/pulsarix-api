import { afterAll, describe, expect, test } from "bun:test";
import { setOverrides } from "../../../i18n/overrides";
import { ship, shippedLanguages } from "../../../i18n/shipped";
import type { FormField } from "../models";
import {
  impactChoices,
  keptChoices,
  presetNames,
  presetText,
  typeChoices,
} from "./preset-texts.rules";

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

describe("keptChoices", () => {
  const field = (choices: { id: string; labels: [] }[]) =>
    ({ choices }) as unknown as FormField;

  test("are every preset when none is listed", () => {
    expect(keptChoices(field([]), "impact").map((one) => one.id)).toEqual(
      impactChoices().map((one) => one.id),
    );
  });

  test("are the listed ones that are still presets", () => {
    const [first] = typeChoices();
    const listed = [
      { id: first?.id ?? "", labels: [] as [] },
      { id: "gone", labels: [] as [] },
    ];
    expect(keptChoices(field(listed), "type").map((one) => one.id)).toEqual([
      first?.id ?? "",
    ]);
  });
});
