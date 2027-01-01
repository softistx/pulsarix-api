import type { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import {
  type AssignedFilter,
  type AssignedSort,
  afterDue,
  assignedFields,
  chipMatch,
  countsGroup,
  dayStart,
  encodeDue,
  scopeMatch,
} from "../dashboard.assigned.utils";
import { after, decode, encode, lateOf } from "../dashboard.utils";
import type { DashboardParent } from "./base.service";

export const DEFAULT_FIRST = 8;
const MAX_FIRST = 100;

interface Row {
  _id: ObjectId;
  late: number;
  priorityLevel: number;
  updatedAt: Date;
  dueKey: Date;
}

const NO_COUNTS = {
  total: 0,
  overdue: 0,
  today: 0,
  nextSevenDays: 0,
  later: 0,
  noDueDate: 0,
  urgent: 0,
  inProgress: 0,
};

export interface AssignedQuery {
  filter?: AssignedFilter | null | undefined;
  sort?: AssignedSort | null | undefined;
}

// The viewer's open issues of the active projects, `first` at a time. By
// default late first, then the higher priority, then the most recently
// updated; with `sort: due`, the oldest due date first, no due date last.
export async function assignedPage(
  parent: DashboardParent,
  first: number,
  cursor: string | null | undefined,
  query: AssignedQuery = {},
) {
  if (!Number.isInteger(first) || first < 1 || first > MAX_FIRST) {
    throw invalid([{ path: "first", code: "validation.errors.out-of-range" }]);
  }
  const byDue = query.sort === "due";
  const filter = query.filter ?? {};
  let position: object | null = null;
  if (cursor) {
    position = byDue
      ? afterDue(cursor, parent.today)
      : after(decode(cursor, parent.today));
  }
  const base = await parent.base();
  const empty = {
    nodes: [],
    totalCount: 0,
    lateCount: 0,
    counts: NO_COUNTS,
    endCursor: null,
    hasNextPage: false,
  };
  if (base.openIds.length === 0) return empty;

  const scoped = [
    {
      $match: {
        assigneeId: parent.viewerId,
        statusId: { $in: base.openIds },
      },
    },
    { $addFields: { late: lateOf(parent.startOfToday) } },
    { $addFields: assignedFields(base) },
    { $match: scopeMatch(filter) },
  ];
  const day = (days: number) =>
    dayStart(parent.startOfToday, days, parent.timeZone);
  const issues = parent.mongo.db.issues;
  const [rows, totals] = await Promise.all([
    issues.raw
      .aggregate([
        ...scoped,
        { $match: chipMatch(filter, base) },
        ...(position ? [{ $match: position }] : []),
        {
          $sort: byDue
            ? { dueKey: 1, _id: 1 }
            : { late: -1, priorityLevel: -1, updatedAt: -1, _id: -1 },
        },
        { $limit: first + 1 },
        { $project: { late: 1, priorityLevel: 1, updatedAt: 1, dueKey: 1 } },
      ])
      .toArray() as Promise<Row[]>,
    issues.raw
      .aggregate([
        ...scoped,
        {
          $group: countsGroup(filter, base, {
            today: parent.startOfToday,
            tomorrow: day(1),
            week: day(8),
          }),
        },
      ])
      .toArray() as Promise<(typeof NO_COUNTS)[]>,
  ]);
  const page = rows.slice(0, first);
  const found = await issues.findMany({
    filter: { _id: { $in: page.map((r) => r._id) } } as never,
  });
  const byId = new Map(found.map((issue) => [issue.id, issue]));
  const projects = new Map(base.projects.map((p) => [p._id.toHexString(), p]));
  const nodes = page.flatMap((row) => {
    const issue = byId.get(row._id.toHexString());
    const status = issue && base.statuses.get(issue.statusId.toHexString());
    const project = issue && projects.get(issue.projectId.toHexString());
    return issue && status && project
      ? [
          {
            issue,
            status,
            projectKey: project.key,
            projectName: project.name,
            late: row.late === 1,
          },
        ]
      : [];
  });
  const last = page.at(-1);
  const hasNextPage = rows.length > first;
  const counts = totals[0] ?? NO_COUNTS;
  const endCursor = (row: Row) =>
    byDue
      ? encodeDue(row.dueKey, row._id.toHexString(), parent.today)
      : encode([
          row.late,
          row.priorityLevel,
          row.updatedAt.getTime(),
          row._id.toHexString(),
          parent.today,
        ]);
  return {
    nodes,
    totalCount: counts.total,
    lateCount: counts.overdue,
    counts,
    endCursor: hasNextPage && last ? endCursor(last) : null,
    hasNextPage,
  };
}
