import { describe, expect, test } from "bun:test";
import {
  entryChanges,
  noteOf,
  redactedChanges,
  remainingSeconds,
  timedSpan,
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
