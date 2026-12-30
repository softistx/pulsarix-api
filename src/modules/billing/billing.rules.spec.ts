import { describe, expect, test } from "bun:test";
import {
  isRounding,
  isTicketBillable,
  MAX_MEMBER_RATES,
  MAX_RATE,
  memberRateIssues,
  rateIssues,
  resolveRate,
} from "./billing.rules";

const project = {
  hourlyRate: 200,
  memberRates: [{ accountId: "a", rate: 300 }],
};

describe("resolveRate", () => {
  test("takes the member's, then the project's, then the organisation's", () => {
    expect(resolveRate("a", project, 100)).toBe(300);
    expect(resolveRate("b", project, 100)).toBe(200);
    expect(resolveRate("b", { ...project, hourlyRate: null }, 100)).toBe(100);
    expect(resolveRate("b", null, 100)).toBe(100);
    expect(resolveRate("b", null, null)).toBeNull();
  });

  test("keeps a rate of zero", () => {
    const free = { hourlyRate: 0, memberRates: [] };
    expect(resolveRate("a", free, 100)).toBe(0);
  });
});

describe("isTicketBillable", () => {
  const billed = { billable: true };
  const unbilled = { billable: false };

  test("lets a label that says no win", () => {
    const labels = [{ billable: true }, { billable: false }];
    expect(isTicketBillable(labels, billed)).toBe(false);
  });

  test("else a label that says yes, else the project", () => {
    expect(isTicketBillable([{ billable: true }], unbilled)).toBe(true);
    expect(isTicketBillable([{ billable: null }, {}], unbilled)).toBe(false);
    expect(isTicketBillable([], billed)).toBe(true);
  });
});

describe("input checks", () => {
  test("bounds a rate", () => {
    expect(rateIssues("hourlyRate", 0)).toEqual([]);
    expect(rateIssues("hourlyRate", -1)).toHaveLength(1);
    expect(rateIssues("hourlyRate", MAX_RATE + 1)).toHaveLength(1);
  });

  test("refuses an account given twice, and too long a list", () => {
    const twice = [
      { accountId: "a", rate: 1 },
      { accountId: "a", rate: 2 },
    ];
    expect(memberRateIssues(twice)[0]?.path).toBe("memberRates.1.accountId");
    const many = Array.from({ length: MAX_MEMBER_RATES + 1 }, (_, i) => ({
      accountId: `${i}`,
      rate: 1,
    }));
    expect(memberRateIssues(many)[0]?.path).toBe("memberRates");
  });

  test("takes only the four roundings", () => {
    expect([0, 6, 15, 30].every(isRounding)).toBe(true);
    expect(isRounding(10)).toBe(false);
  });
});
