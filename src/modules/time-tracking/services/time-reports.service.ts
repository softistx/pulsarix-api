import { InvalidCursorError } from "@softistx/mongo";
import type { Document } from "mongodb";
import { addDays } from "../../../core/shared/days";
import { invalid } from "../../../core/shared/errors";
import type { TimeEntryDocument } from "../time-tracking.model";
import { weekGrid, weekOf } from "../time-tracking.rules";
import {
  entryMatch,
  type TimeFilter,
  type TimeViewer,
} from "../time-tracking.search";
import type { TimeTrackingMongo } from "./time-tracking.service";

export const MAX_ENTRY_PAGE = 100;
// The most tickets one summary lists; its totals cover all of them.
export const MAX_SUMMARY_ROWS = 500;

export interface TimeEntryPage {
  nodes: TimeEntryDocument[];
  endCursor: string | null;
  hasNextPage: boolean;
}

export interface TimeSummaryRowView {
  issueId: string;
  seconds: number;
  entries: number;
}

export interface TimeSummaryView {
  rows: TimeSummaryRowView[];
  totalSeconds: number;
  totalEntries: number;
  ticketCount: number;
  truncated: boolean;
}

export type TimeWeekView = ReturnType<typeof weekGrid<TimeEntryDocument>> & {
  suggestions: { issueId: string }[];
};

interface Grouped extends Document {
  rows: { _id: { toHexString(): string }; seconds: number; entries: number }[];
  total: { seconds: number; entries: number; tickets: number }[];
}

const summaryStages = (match: Record<string, unknown>): Document[] => [
  { $match: match },
  {
    $group: {
      _id: "$issueId",
      seconds: { $sum: "$durationSeconds" },
      entries: { $sum: 1 },
    },
  },
  {
    $facet: {
      rows: [{ $sort: { seconds: -1, _id: 1 } }, { $limit: MAX_SUMMARY_ROWS }],
      total: [
        {
          $group: {
            _id: null,
            seconds: { $sum: "$seconds" },
            entries: { $sum: "$entries" },
            tickets: { $sum: 1 },
          },
        },
      ],
    },
  },
];

// What is read of the logged time: every method goes through `entryMatch`.
export class TimeReportsService {
  constructor(
    private readonly mongo: TimeTrackingMongo,
    private readonly viewer: TimeViewer,
  ) {}

  // The newest day first, then the newest written.
  async list(args: {
    filter?: TimeFilter | null | undefined;
    first?: number | null | undefined;
    after?: string | null | undefined;
  }): Promise<TimeEntryPage> {
    const limit = args.first ?? 50;
    const match = await entryMatch(this.mongo, this.viewer, args.filter ?? {});
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ENTRY_PAGE) {
      throw invalid([
        { path: "first", code: "validation.errors.out-of-range" },
      ]);
    }
    try {
      const page = await this.mongo.db.timeEntries.paginateByCursor({
        filter: match as never,
        orderBy: "date",
        direction: "desc",
        limit,
        after: args.after ?? null,
        scope: `${this.viewer.viewerId}:${JSON.stringify(args.filter ?? {})}`,
      });
      return {
        nodes: page.items,
        endCursor: page.nextCursor,
        hasNextPage: page.nextCursor !== null,
      };
    } catch (error) {
      if (error instanceof InvalidCursorError) {
        throw invalid([{ path: "after", code: "validation.errors.invalid" }]);
      }
      throw error;
    }
  }

  // Grouped by ticket in the database, the longest first.
  async summary(
    filter: TimeFilter | null | undefined,
  ): Promise<TimeSummaryView> {
    const match = await entryMatch(this.mongo, this.viewer, filter ?? {});
    const [found] = await this.mongo.db.timeEntries.raw
      .aggregate<Grouped>(summaryStages(match))
      .toArray();
    const total = found?.total[0];
    const rows = (found?.rows ?? []).map((row) => ({
      issueId: row._id.toHexString(),
      seconds: row.seconds,
      entries: row.entries,
    }));
    return {
      rows,
      totalSeconds: total?.seconds ?? 0,
      totalEntries: total?.entries ?? 0,
      ticketCount: total?.tickets ?? 0,
      truncated: (total?.tickets ?? 0) > rows.length,
    };
  }

  // The viewer's own week, whatever their rights, and last week's tickets that
  // have no time in this one.
  async week(date: string): Promise<TimeWeekView> {
    const days = weekOf(date);
    const [from, to] = [days[0] as string, days.at(-1) as string];
    const own = { accountIds: [this.viewer.viewerId] };
    const match = await entryMatch(this.mongo, this.viewer, {
      ...own,
      from,
      to,
    });
    const before = await entryMatch(this.mongo, this.viewer, {
      ...own,
      from: addDays(from, -7),
      to: addDays(to, -7),
    });
    const entries = await this.mongo.db.timeEntries.findMany({
      filter: match as never,
      sort: { date: 1, _id: 1 },
    });
    const grid = weekGrid(days, entries);
    const held = new Set(grid.rows.map((row) => row.issueId));
    const earlier = await this.mongo.db.timeEntries.raw
      .aggregate<{ _id: { toHexString(): string } }>([
        { $match: before },
        { $group: { _id: "$issueId" } },
        { $sort: { _id: 1 } },
      ])
      .toArray();
    return {
      ...grid,
      suggestions: earlier
        .map((row) => ({ issueId: row._id.toHexString() }))
        .filter((row) => !held.has(row.issueId)),
    };
  }
}
