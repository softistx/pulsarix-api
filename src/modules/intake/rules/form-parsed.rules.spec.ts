import { describe, expect, test } from "bun:test";
import type { FormField } from "../../forms/public";
import { hasValue, parsedAnswer } from "./form-parsed.rules";

const field = {
  kind: "multiChoice",
  options: [
    { id: "a", code: "red", label: "Red", colour: "#ff0000" },
    { id: "b", code: "blue", label: "Blue", colour: "#0000ff" },
  ],
} as unknown as FormField;

describe("form answers", () => {
  test("an answer with nothing in it has no value", () => {
    expect(hasValue({ fieldId: "x" })).toBe(false);
    expect(hasValue({ fieldId: "x", number: 0 })).toBe(true);
  });

  test("gives the chosen options back under their own ids, in order", () => {
    const parsed = parsedAnswer(field, {
      fieldId: "x",
      optionIds: ["b", "a"],
    });
    expect(parsed).toEqual({ value: ["a", "b"] });
  });
});
