import type { ReportState } from "../models";

// The total of some counts.
export const sumOf = (counts: Iterable<number>) =>
  [...counts].reduce((total, n) => total + n, 0);

export interface RequestCounts {
  new: number;
  accepted: number;
  declined: number;
  closed: number;
  clientWaiting: number;
  total: number;
  toHandle: number;
}

// One group of an aggregation by state, `waiting` of its `count` reports
// waiting on the team.
export interface CountRow {
  state: ReportState;
  count: number;
  waiting: number;
}

export function countsOf(rows: readonly CountRow[]): RequestCounts {
  const counts: RequestCounts = {
    new: 0,
    accepted: 0,
    declined: 0,
    closed: 0,
    clientWaiting: 0,
    total: 0,
    toHandle: 0,
  };
  for (const row of rows) {
    counts[row.state] += row.count;
    counts.clientWaiting += row.waiting;
    counts.total += row.count;
    counts.toHandle += row.state === "new" ? row.count : row.waiting;
  }
  return counts;
}

// The accumulators of the group a `CountRow` comes from.
export const COUNT_ACCUMULATORS = {
  count: { $sum: 1 },
  waiting: { $sum: { $cond: [{ $eq: ["$clientWaiting", true] }, 1, 0] } },
} as const;
