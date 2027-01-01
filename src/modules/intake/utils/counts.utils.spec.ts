import { describe, expect, test } from "bun:test";
import { countsOf, sumOf } from "./counts.utils";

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

describe("countsOf", () => {
  test("adds the groups by state, the waiting ones and the total", () => {
    expect(
      countsOf([
        { state: "new", count: 2, waiting: 1 },
        { state: "new", count: 1, waiting: 0 },
        { state: "closed", count: 3, waiting: 0 },
      ]),
    ).toEqual({
      new: 3,
      accepted: 0,
      declined: 0,
      closed: 3,
      clientWaiting: 1,
      total: 6,
      toHandle: 3,
    });
  });
});
