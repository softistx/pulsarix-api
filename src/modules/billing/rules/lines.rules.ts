import { addDays } from "../../../core/shared/days";
import type { FieldIssue } from "../../../core/shared/errors";
import type { RoundingMinutes } from "./rates.rules";

export const MAX_PERIOD_DAYS = 366;
export const MAX_EXCLUDED = 500;
// What one billing holds, and what is read to build it.
export const MAX_BILLING_ENTRIES = 5000;
export const MAX_BILLING_LINES = 500;
export const MAX_SCANNED_ENTRIES = 20_000;

// A billable entry with the rate it would be billed at, null when none is set.
export interface PricedEntry {
  id: string;
  issueId: string;
  projectId: string;
  seconds: number;
  rate: number | null;
}

// The time of one ticket at one rate.
export interface RatedTime {
  issueId: string;
  projectId: string;
  seconds: number;
  billedSeconds: number;
  rate: number;
  amount: number;
}

export interface UnpricedTime {
  issueId: string;
  projectId: string;
  seconds: number;
}

export function periodIssues(from: string, to: string): FieldIssue[] {
  if (to >= from && to <= addDays(from, MAX_PERIOD_DAYS - 1)) return [];
  return [{ path: "to", code: "validation.errors.out-of-range" }];
}

// Rounded UP to the project's step; 0 keeps the time as it is.
export function billedSecondsOf(
  seconds: number,
  roundingMinutes: RoundingMinutes,
): number {
  const step = roundingMinutes * 60;
  return step ? Math.ceil(seconds / step) * step : seconds;
}

// In the currency's minor unit, to the nearest one (half up). In integers: the
// product passes 2^53 before the division.
export const amountOf = (billedSeconds: number, rate: number): number =>
  Number((BigInt(billedSeconds) * BigInt(rate) + 1800n) / 3600n);

// One line per ticket and rate, rounded on the line's total; the time of a
// ticket with no rate is set apart, never billed at 0.
export function billingLines(
  entries: readonly PricedEntry[],
  roundingOf: (projectId: string) => RoundingMinutes,
): { lines: RatedTime[]; unpriced: UnpricedTime[] } {
  const rated = new Map<string, PricedEntry>();
  const unpriced = new Map<string, UnpricedTime>();
  for (const { id, issueId, projectId, seconds, rate } of entries) {
    if (rate === null) {
      const total = (unpriced.get(issueId)?.seconds ?? 0) + seconds;
      unpriced.set(issueId, { issueId, projectId, seconds: total });
      continue;
    }
    const key = `${issueId}:${rate}`;
    const total = (rated.get(key)?.seconds ?? 0) + seconds;
    rated.set(key, { id, issueId, projectId, seconds: total, rate });
  }
  const lines = [...rated.values()].map((found) => {
    const rate = found.rate as number;
    const billedSeconds = billedSecondsOf(
      found.seconds,
      roundingOf(found.projectId),
    );
    return {
      issueId: found.issueId,
      projectId: found.projectId,
      seconds: found.seconds,
      billedSeconds,
      rate,
      amount: amountOf(billedSeconds, rate),
    };
  });
  return { lines, unpriced: [...unpriced.values()] };
}

export function totalsOf(
  lines: readonly Pick<RatedTime, "seconds" | "billedSeconds" | "amount">[],
) {
  const totals = { seconds: 0, billedSeconds: 0, amount: 0 };
  for (const line of lines) {
    totals.seconds += line.seconds;
    totals.billedSeconds += line.billedSeconds;
    totals.amount += line.amount;
  }
  return totals;
}

export const tooLarge = (entries: number, lines: number): boolean =>
  entries > MAX_BILLING_ENTRIES || lines > MAX_BILLING_LINES;

// Of everything that would be billed: it changes with an entry, its time, its
// ticket, its rate, the rounding or the currency.
export function fingerprintOf(
  currency: string,
  entries: readonly PricedEntry[],
  roundingOf: (projectId: string) => RoundingMinutes,
): string {
  const parts = entries
    .map(({ id, issueId, projectId, seconds, rate }) =>
      [id, issueId, seconds, rate, roundingOf(projectId)].join(":"),
    )
    .sort();
  return new Bun.CryptoHasher("sha256")
    .update([currency, ...parts].join("|"))
    .digest("hex");
}
