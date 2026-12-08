import { describe, expect, test } from "bun:test";
import { nextPreviousKeys } from "./projects.rules";

describe("nextPreviousKeys", () => {
  test("adds the old key once, after the others", () => {
    expect(nextPreviousKeys([], "ONE", "TWO")).toEqual(["ONE"]);
    expect(nextPreviousKeys(["ONE"], "TWO", "THREE")).toEqual(["ONE", "TWO"]);
    expect(nextPreviousKeys(["TWO"], "TWO", "THREE")).toEqual(["TWO"]);
  });

  test("takes the new key off when the project goes back to it", () => {
    expect(nextPreviousKeys(["ONE", "TWO"], "THREE", "ONE")).toEqual([
      "TWO",
      "THREE",
    ]);
  });
});
