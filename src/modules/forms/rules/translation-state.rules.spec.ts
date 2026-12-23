import { describe, expect, test } from "bun:test";
import { sourceHash, translationState } from "./translation-state.rules";

describe("translation state", () => {
  test("the hash ignores surrounding white space only", () => {
    expect(sourceHash("  Name \n")).toBe(sourceHash("Name"));
    expect(sourceHash("name")).not.toBe(sourceHash("Name"));
    expect(sourceHash("Name")).toHaveLength(32);
  });

  test("a changed source is outdated, or to review for a person's", () => {
    const hash = sourceHash("Name");
    const automatic = { origin: "automatic" as const, sourceHash: hash };
    const human = { origin: "human" as const, sourceHash: hash };
    expect(translationState(null, "Name")).toBe("missing");
    expect(translationState(automatic, "Name")).toBe("current");
    expect(translationState(automatic, "Full name")).toBe("outdated");
    expect(translationState(human, "Full name")).toBe("to-review");
  });
});
