import { describe, expect, test } from "bun:test";
import type { FormField } from "../../forms/public";
import { optionsOf, said, shapeOf } from "./form-shapes.rules";

const words = {
  language: "fr",
  mainLanguage: "en",
  signature: "Signature",
  callouts: { info: "Info", warning: "Attention", important: "Important" },
};

const field = (more: Partial<FormField>) =>
  ({
    source: "custom",
    kind: "text",
    options: [],
    choices: [],
    optionLabels: [],
    multiline: false,
    ...more,
  }) as FormField;

describe("the shape of a question", () => {
  test("follows its source, then its kind", () => {
    const shape = (more: Partial<FormField>) => shapeOf(field(more), ["A"]);
    expect(shape({ source: "attachments" })).toBe("attachments");
    expect(shape({ source: "email" })).toMatchObject({ kind: "text" });
    expect(shape({ kind: "number" })).toMatchObject({ kind: "text" });
    expect(shape({ kind: "multiChoice" })).toBe("boxes");
    expect(shape({ kind: "person" })).toBe("person");
    expect(shape({ kind: null })).toBe("unsupported");
    expect(shapeOf(field({ source: "impact" }), [])).toBe("noChoices");
  });

  test("offers the choices as labelled in the language", () => {
    const one = field({
      kind: "singleChoice",
      options: [{ id: "a", code: "a", label: "Yes", colour: "" }],
      optionLabels: [{ id: "a", labels: [{ language: "fr", label: " Oui " }] }],
    });
    expect(optionsOf(one, words)).toEqual(["Oui"]);
    expect(optionsOf(one, { ...words, language: "de" })).toEqual(["Yes"]);
  });

  test("prints a text without pictures or stray spaces", () => {
    const texts = [{ language: "en", label: " A\r\nb\t\tc 🙂 " }];
    expect(said(texts, words)).toBe("A\nb c");
  });
});
