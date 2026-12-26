import { describe, expect, test } from "bun:test";
import { requiredFormVersion } from "./public-link.rules";
import { submitInput } from "./submit-input.rules";

const report = (formVersionId?: string) =>
  submitInput.parse({ title: "t", filledInMs: 1, formVersionId });

describe("a public link's submission", () => {
  test("names the form version it answers", () => {
    expect(requiredFormVersion(report("v1")).formVersionId).toBe("v1");
  });

  test("is refused without one", () => {
    expect(() => requiredFormVersion(report())).toThrow();
  });
});
