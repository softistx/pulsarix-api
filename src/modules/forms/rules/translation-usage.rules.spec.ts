import { describe, expect, test } from "bun:test";
import { capReached, monthOf } from "./translation-usage.rules";

describe("the translation cap", () => {
  test("counts in UTC months", () => {
    expect(monthOf(new Date("2026-04-01T01:00:00+02:00"))).toBe("2026-03");
  });

  test("is reached when spent or stopped under it, and by a cap of 0", () => {
    expect(capReached(null, 100)).toBe(false);
    expect(capReached(null, 0)).toBe(true);
    expect(capReached({ tokens: 100, stoppedAt: null }, 100)).toBe(true);
    expect(capReached({ tokens: 90, stoppedAt: 100 }, 100)).toBe(true);
    expect(capReached({ tokens: 90, stoppedAt: 100 }, 200)).toBe(false);
  });
});
