import { describe, expect, test } from "bun:test";
import {
  amountOf,
  billedSecondsOf,
  billingLines,
  fingerprintOf,
  MAX_BILLING_ENTRIES,
  MAX_BILLING_LINES,
  type PricedEntry,
  periodIssues,
  tooLarge,
  totalsOf,
} from "./lines.rules";

const entry = (over: Partial<PricedEntry> = {}): PricedEntry => ({
  id: "e1",
  issueId: "i1",
  projectId: "p1",
  seconds: 600,
  rate: 6000,
  ...over,
});
const quarter = () => 15 as const;

describe("billing lines", () => {
  test("round the line's total up, not each entry", () => {
    const { lines } = billingLines([entry(), entry({ id: "e2" })], quarter);
    expect(lines).toEqual([
      {
        issueId: "i1",
        projectId: "p1",
        seconds: 1200,
        billedSeconds: 1800,
        rate: 6000,
        amount: 3000,
      },
    ]);
    expect(billedSecondsOf(1800, 30)).toBe(1800);
    expect(billedSecondsOf(61, 0)).toBe(61);
    expect(billedSecondsOf(61, 6)).toBe(360);
  });

  test("keep one line per ticket and rate, a rate of 0 included", () => {
    const { lines, unpriced } = billingLines(
      [
        entry(),
        entry({ id: "e2", rate: 0 }),
        entry({ id: "e3", issueId: "i2" }),
        entry({ id: "e4", rate: null }),
        entry({ id: "e5", rate: null }),
      ],
      () => 0,
    );
    expect(lines.map((line) => [line.issueId, line.rate])).toEqual([
      ["i1", 6000],
      ["i1", 0],
      ["i2", 6000],
    ]);
    expect(unpriced).toEqual([
      { issueId: "i1", projectId: "p1", seconds: 1200 },
    ]);
  });

  test("amounts go to the nearest minor unit, past 2^53 too", () => {
    expect(amountOf(600, 1000)).toBe(167);
    expect(amountOf(1200, 1000)).toBe(333);
    expect(amountOf(1800, 1)).toBe(1);
    expect(amountOf(1799, 1)).toBe(0);
    expect(amountOf(432_000_000, 1_000_000_000)).toBe(120_000_000_000_000);
  });

  test("totals are the sums of the lines", () => {
    const { lines } = billingLines(
      [entry({ rate: 1000 }), entry({ issueId: "i2", rate: 1000 })],
      () => 0,
    );
    expect(totalsOf(lines)).toEqual({
      seconds: 1200,
      billedSeconds: 1200,
      amount: 334,
    });
  });

  test("the fingerprint follows what is billed, not the order", () => {
    const print = (entries: PricedEntry[], step: 0 | 15 = 0) =>
      fingerprintOf("EUR", entries, () => step);
    const both = [entry(), entry({ id: "e2" })];
    const first = print(both);
    expect(print([...both].reverse())).toBe(first);
    expect(print(both, 15)).not.toBe(first);
    expect(print([entry(), entry({ id: "e2", rate: 1 })])).not.toBe(first);
    expect(print([entry(), entry({ id: "e2", seconds: 660 })])).not.toBe(first);
    expect(print([entry()])).not.toBe(first);
    expect(fingerprintOf("XAF", both, () => 0)).not.toBe(first);
  });

  test("a period runs forward, 366 days at most", () => {
    expect(periodIssues("2026-01-01", "2026-01-01")).toEqual([]);
    expect(periodIssues("2028-01-01", "2028-12-31")).toEqual([]);
    expect(periodIssues("2026-01-02", "2026-01-01")).toHaveLength(1);
    expect(periodIssues("2026-01-01", "2027-01-02")).toHaveLength(1);
  });

  test("a billing is capped in entries and in lines", () => {
    expect(tooLarge(MAX_BILLING_ENTRIES, MAX_BILLING_LINES)).toBe(false);
    expect(tooLarge(MAX_BILLING_ENTRIES + 1, 1)).toBe(true);
    expect(tooLarge(1, MAX_BILLING_LINES + 1)).toBe(true);
  });
});
