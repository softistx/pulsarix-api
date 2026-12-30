import { describe, expect, test } from "bun:test";
import {
  entryChanges,
  noteOf,
  readableAccounts,
  redactedChanges,
  remainingSeconds,
  timedSpan,
  weekGrid,
  weekOf,
} from "./time-tracking.rules";

const entry = { date: "2026-03-02", durationSeconds: 900, accountId: "a" };

describe("time rules", () => {
  test("a timed span is too short under a minute and capped over a day", () => {
    const start = new Date("2026-03-02T08:00:00Z");
    const after = (seconds: number) =>
      timedSpan(start, new Date(start.getTime() + seconds * 1000));
    expect(after(59)).toEqual({ outcome: "tooShort", seconds: 0 });
    expect(after(60)).toEqual({ outcome: "saved", seconds: 60 });
    expect(after(86_400)).toEqual({ outcome: "saved", seconds: 86_400 });
    expect(after(86_401)).toEqual({ outcome: "capped", seconds: 86_400 });
  });

  test("the remaining time needs an estimate and never goes below zero", () => {
    expect(remainingSeconds(null, 100)).toBeNull();
    expect(remainingSeconds(1, 600)).toBe(3000);
    expect(remainingSeconds(1, 7200)).toBe(0);
  });

  test("a blank note is no note", () => {
    expect(noteOf("  ")).toBeNull();
    expect(noteOf(" done ")).toBe("done");
  });

  test("another member's entry is redacted unless the reader manages time", () => {
    const changes = entryChanges(null, entry);
    expect(redactedChanges(changes, "a", false)).toEqual(changes);
    expect(redactedChanges(changes, "b", true)).toEqual(changes);
    expect(redactedChanges(changes, "b", false)).toEqual([
      { field: "time", from: null, to: null },
      { field: "timeAccountId", from: null, to: null },
    ]);
  });
});

describe("whose entries a read shows", () => {
  const member = { viewerId: "a", manages: false };
  const manager = { viewerId: "a", manages: true };

  test("everyone's for time:manage, else the viewer's own", () => {
    expect(readableAccounts(undefined, manager)).toBeNull();
    expect(readableAccounts([], manager)).toBeNull();
    expect(readableAccounts(["b", "b"], manager)).toEqual(["b"]);
    expect(readableAccounts(null, member)).toEqual(["a"]);
    expect(readableAccounts(["a"], member)).toEqual(["a"]);
  });

  test("naming anyone else is refused", () => {
    expect(() => readableAccounts(["a", "b"], member)).toThrow();
  });
});

describe("the week", () => {
  test("is the Monday to Sunday holding the day, over a year change", () => {
    const week = [
      "2025-12-29",
      "2025-12-30",
      "2025-12-31",
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
      "2026-01-04",
    ];
    for (const day of week) expect(weekOf(day)).toEqual(week);
    expect(weekOf("2026-01-05")[0]).toBe("2026-01-05");
  });

  test("lays a row per ticket with a cell per day", () => {
    const issueId = { toHexString: () => "x" };
    const grid = weekGrid(weekOf("2026-01-01"), [
      { issueId, date: "2025-12-29", durationSeconds: 60 },
      { issueId, date: "2025-12-29", durationSeconds: 120 },
    ]);
    expect(grid.totalSeconds).toBe(180);
    expect(grid.rows).toHaveLength(1);
    expect(grid.rows[0]?.days.map((day) => day.seconds)).toEqual([
      180, 0, 0, 0, 0, 0, 0,
    ]);
  });
});
