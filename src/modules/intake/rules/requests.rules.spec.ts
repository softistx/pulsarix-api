import { describe, expect, test } from "bun:test";
import type { ClientReportDocument } from "../models";
import { canReopenAt, matches, REOPEN_DAYS, settledAt } from "./requests.rules";

const at = (n: number) => new Date(2026, 0, n);
const report = (over: object) =>
  ({ updatedAt: at(1), ...over }) as ClientReportDocument;

describe("matches", () => {
  test("open is received or in progress", () => {
    expect(matches("OPEN", "received")).toBe(true);
    expect(matches("OPEN", "resolved")).toBe(false);
    expect(matches("RESOLVED", "resolved")).toBe(true);
    expect(matches("DECLINED", "declined")).toBe(true);
    expect(matches("ALL", "declined")).toBe(true);
  });
});

describe("reopening", () => {
  test("counts from the reporter's resolve, else the closing", () => {
    expect(settledAt(report({}), "received")).toBeNull();
    expect(
      settledAt(report({ resolvedByReporterAt: at(3) }), "resolved"),
    ).toEqual(at(3));
    expect(settledAt(report({ closedAt: at(2) }), "resolved")).toEqual(at(2));
    expect(settledAt(report({}), "resolved")).toEqual(at(1));
  });
  test("is possible for 30 days", () => {
    expect(canReopenAt(null, at(1))).toBe(false);
    expect(canReopenAt(at(1), at(1 + REOPEN_DAYS))).toBe(true);
    expect(canReopenAt(at(1), at(2 + REOPEN_DAYS))).toBe(false);
  });
});
