import { describe, expect, test } from "bun:test";
import {
  entryChanges,
  noteOf,
  redactedChanges,
  remainingSeconds,
} from "./time-tracking.rules";

const entry = { date: "2026-03-02", durationSeconds: 900, accountId: "a" };

describe("time rules", () => {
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
