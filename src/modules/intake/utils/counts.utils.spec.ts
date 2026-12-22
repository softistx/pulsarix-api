import { describe, expect, test } from "bun:test";
import { sumOf } from "./counts.utils";

describe("sumOf", () => {
  test("totals the counts, zero when there are none", () => {
    expect(sumOf([])).toBe(0);
    expect(
      sumOf(
        new Map([
          ["a", 2],
          ["b", 3],
        ]).values(),
      ),
    ).toBe(5);
  });
});
