import { describe, expect, test } from "bun:test";
import { canUndo, UNDO_MINUTES } from "./undo.rules";

const now = new Date("2027-01-01T12:00:00Z");
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const declined = {
  state: "declined" as const,
  decidedAt: ago(1),
  mailedState: null,
  resolvedByReporterAt: null,
};

describe("canUndo", () => {
  test("a fresh decline or acceptance without an issue", () => {
    expect(canUndo(declined, false, now)).toBe(true);
    expect(canUndo({ ...declined, state: "accepted" }, false, now)).toBe(true);
  });

  test("not late, mailed, linked, closed or resolved", () => {
    const old = { ...declined, decidedAt: ago(UNDO_MINUTES) };
    expect(canUndo(old, false, now)).toBe(false);
    const mailed = { ...declined, mailedState: "declined" as const };
    expect(canUndo(mailed, false, now)).toBe(false);
    expect(canUndo({ ...declined, state: "accepted" }, true, now)).toBe(false);
    expect(canUndo({ ...declined, state: "closed" }, false, now)).toBe(false);
    const done = { ...declined, resolvedByReporterAt: now };
    expect(canUndo(done, false, now)).toBe(false);
  });
});
