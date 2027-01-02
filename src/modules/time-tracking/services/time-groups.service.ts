import type { Document, ObjectId } from "mongodb";
import {
  entryMatch,
  type TimeFilter,
  type TimeViewer,
} from "../time-tracking.search";
import {
  MAX_SUMMARY_ROWS,
  type TimeSummaryRowView,
  type TimeSummaryView,
} from "./time-reports.service";
import type { TimeTrackingMongo } from "./time-tracking.service";

export type TimeGroupBy = "person" | "project";

export interface TimeGroupView {
  groupBy: TimeGroupBy;
  groupId: string;
  seconds: number;
  entries: number;
  ticketCount: number;
  rows: TimeSummaryRowView[];
  truncated: boolean;
}

export type TimeGroupedSummaryView = Omit<TimeSummaryView, "rows"> & {
  groups: TimeGroupView[];
};

// The field of an entry each grouping reads.
const FIELD = { person: "$accountId", project: "$projectId" } as const;

// An account id is a string, a project id an ObjectId: both print as their id.
type Key = string | ObjectId;

interface Totals {
  _id: Key;
  seconds: number;
  entries: number;
  tickets: number;
}

interface Found extends Document {
  groups: Totals[];
  tickets: { count: number }[];
  rows: {
    _id: { group: Key; issue: ObjectId };
    seconds: number;
    entries: number;
  }[];
}

// The groups, the longest first, from documents holding `seconds` per
// (group, ticket). They are never capped.
const groupStages: Document[] = [
  {
    $group: {
      _id: "$_id.group",
      seconds: { $sum: "$seconds" },
      entries: { $sum: "$entries" },
      tickets: { $sum: 1 },
    },
  },
  { $sort: { seconds: -1, _id: 1 } },
];

// Each group's longest ticket, then each group's second, up to the cap: no
// group is left without rows while another lists many. `$topN` ranks a group's
// tickets by two keys (which `$documentNumber` refuses) and keeps no more than
// the answer can hold.
const rowStages: Document[] = [
  {
    $group: {
      _id: "$_id.group",
      top: {
        $topN: {
          n: MAX_SUMMARY_ROWS,
          sortBy: { seconds: -1, "_id.issue": 1 },
          output: "$$ROOT",
        },
      },
    },
  },
  { $unwind: { path: "$top", includeArrayIndex: "rank" } },
  { $sort: { rank: 1, "top.seconds": -1, _id: 1 } },
  { $limit: MAX_SUMMARY_ROWS },
  { $replaceWith: "$top" },
];

const perTicket = (
  match: Record<string, unknown>,
  groupBy: TimeGroupBy,
): Document[] => [
  { $match: match },
  {
    $group: {
      _id: { group: FIELD[groupBy], issue: "$issueId" },
      seconds: { $sum: "$durationSeconds" },
      entries: { $sum: 1 },
    },
  },
];

// The ids of the groups of `match`, in the order the summary lists them.
export async function groupOrder(
  mongo: TimeTrackingMongo,
  match: Record<string, unknown>,
  groupBy: TimeGroupBy,
): Promise<string[]> {
  const found = await mongo.db.timeEntries.raw
    .aggregate<Totals>([...perTicket(match, groupBy), ...groupStages])
    .toArray();
  return found.map((group) => String(group._id));
}

function viewOf(found: Found, groupBy: TimeGroupBy): TimeGroupedSummaryView {
  const rows = new Map<string, TimeSummaryRowView[]>();
  for (const { _id, seconds, entries } of found.rows) {
    const key = String(_id.group);
    const own = rows.get(key) ?? [];
    own.push({ issueId: _id.issue.toHexString(), seconds, entries });
    rows.set(key, own);
  }
  const groups = found.groups.map(({ _id, seconds, entries, tickets }) => {
    const own = rows.get(String(_id)) ?? [];
    return {
      groupBy,
      groupId: String(_id),
      seconds,
      entries,
      ticketCount: tickets,
      rows: own,
      truncated: tickets > own.length,
    };
  });
  return {
    groups,
    totalSeconds: groups.reduce((sum, group) => sum + group.seconds, 0),
    totalEntries: groups.reduce((sum, group) => sum + group.entries, 0),
    ticketCount: found.tickets[0]?.count ?? 0,
    truncated: groups.some((group) => group.truncated),
  };
}

// The logged time by person or project, over the same `entryMatch` as every
// other read.
export class TimeGroupsService {
  constructor(
    private readonly mongo: TimeTrackingMongo,
    private readonly viewer: TimeViewer,
  ) {}

  // One aggregation for the groups, their rows and the totals.
  async summary(
    filter: TimeFilter | null | undefined,
    groupBy: TimeGroupBy,
  ): Promise<TimeGroupedSummaryView> {
    const match = await entryMatch(this.mongo, this.viewer, filter ?? {});
    const [found] = await this.mongo.db.timeEntries.raw
      .aggregate<Found>([
        ...perTicket(match, groupBy),
        {
          $facet: {
            groups: groupStages,
            tickets: [{ $group: { _id: "$_id.issue" } }, { $count: "count" }],
            rows: rowStages,
          },
        },
      ])
      .toArray();
    return viewOf(found as Found, groupBy);
  }
}
