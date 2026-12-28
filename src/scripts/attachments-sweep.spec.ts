import { describe, expect, test } from "bun:test";
import { parseSweepArgs, sweepReport, usage } from "./attachments-sweep";

describe("parseSweepArgs", () => {
  test("is a dry run unless --apply is given", () => {
    expect(parseSweepArgs([])).toEqual({ apply: false });
    expect(parseSweepArgs(["--apply"])).toEqual({ apply: true });
  });

  test("refuses anything else", () => {
    expect(() => parseSweepArgs(["--aply"])).toThrow(usage);
    expect(() => parseSweepArgs(["apply"])).toThrow(usage);
  });
});

describe("sweepReport", () => {
  test("counts the objects and bytes and names the keys", () => {
    expect(
      sweepReport({
        orphans: [
          { key: "a", bytes: 2 },
          { key: "b", bytes: 3 },
        ],
        strangers: [{ key: "c", bytes: 7 }],
        young: 4,
        unknown: 5,
      }),
    ).toEqual([
      "orphans: 2 objects, 5 bytes",
      "  a",
      "  b",
      "unknown or suspended organisations (never removed): 1 objects, 7 bytes",
      "  c",
      "younger than 24 h (skipped): 4 objects",
      "not attachment keys (never removed): 5 objects",
    ]);
  });
});
