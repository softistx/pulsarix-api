import type { ObjectId } from "mongodb";
import { invalid } from "../../core/shared/errors";
import { idOrInvalid } from "../../core/shared/ids";
import { aggregateIssues } from "../issues/public";
import type { TimeTrackingMongo } from "./services";
import { tooManyTickets } from "./time-tracking.errors";
import { readableAccounts } from "./time-tracking.rules";

// For each root, its id and those of every issue under it: one read per level
// of the hierarchy for all the roots together.
export async function subtrees(
  mongo: TimeTrackingMongo,
  roots: ObjectId[],
): Promise<string[][]> {
  const children = new Map<string, string[]>();
  const seen = new Set(roots.map((id) => id.toHexString()));
  let level = roots;
  while (level.length > 0) {
    const found = await mongo.db.issues.findMany({
      filter: { parentId: { $in: level } },
    });
    for (const issue of found) {
      const parent = issue.parentId?.toHexString() ?? "";
      children.set(parent, [...(children.get(parent) ?? []), issue.id]);
    }
    const fresh = found.filter((issue) => !seen.has(issue.id));
    for (const issue of fresh) seen.add(issue.id);
    level = fresh.map((issue) => issue._id);
  }
  return roots.map((root) => {
    const tree = new Set([root.toHexString()]);
    // A set walked while it grows: each member's children join it once.
    for (const id of tree) {
      for (const child of children.get(id) ?? []) tree.add(child);
    }
    return [...tree];
  });
}

export interface TimeFilter {
  projectIds?: readonly string[] | null | undefined;
  accountIds?: readonly string[] | null | undefined;
  from?: string | null | undefined;
  to?: string | null | undefined;
  labelIds?: readonly string[] | null | undefined;
  issueIds?: readonly string[] | null | undefined;
}

// Who reads, and whether they hold `time:manage`.
export interface TimeViewer {
  viewerId: string;
  manages: boolean;
}

// The most tickets a label filter goes through.
export const MAX_LABELLED_TICKETS = 10_000;

const idsOf = (given: readonly string[], path: string) =>
  given.map((id) => idOrInvalid(id, path));

// The tickets carrying any of these labels (index `issues_labelIds`).
async function labelledIssues(
  mongo: TimeTrackingMongo,
  labelIds: ObjectId[],
  projectIds: ObjectId[] | null,
): Promise<ObjectId[]> {
  const found = await aggregateIssues<{ _id: ObjectId }>(mongo, [
    {
      $match: {
        labelIds: { $in: labelIds },
        ...(projectIds && { projectId: { $in: projectIds } }),
      },
    },
    { $limit: MAX_LABELLED_TICKETS + 1 },
    { $project: { _id: 1 } },
  ]);
  if (found.length > MAX_LABELLED_TICKETS) throw tooManyTickets();
  return found.map((issue) => issue._id);
}

// THE filter of every read of entries (list, summary, week, CSV): the rights
// first, then what was asked. Typed for a raw aggregation as for a find.
export async function entryMatch(
  mongo: TimeTrackingMongo,
  viewer: TimeViewer,
  filter: TimeFilter,
): Promise<Record<string, unknown>> {
  const accounts = readableAccounts(filter.accountIds, viewer);
  const { from, to } = filter;
  if (from && to && from > to) {
    throw invalid([
      { path: "filter.to", code: "validation.errors.out-of-range" },
    ]);
  }
  const projects = filter.projectIds?.length
    ? idsOf(filter.projectIds, "filter.projectIds")
    : null;
  const tickets = filter.issueIds?.length
    ? idsOf(filter.issueIds, "filter.issueIds")
    : null;
  const labelled = filter.labelIds?.length
    ? await labelledIssues(
        mongo,
        idsOf(filter.labelIds, "filter.labelIds"),
        projects,
      )
    : null;
  // Both asked: the tickets named that also carry a label.
  const issues =
    tickets && labelled
      ? tickets.filter((id) => labelled.some((other) => other.equals(id)))
      : (tickets ?? labelled);
  return {
    ...(accounts && { accountId: { $in: accounts } }),
    ...(projects && { projectId: { $in: projects } }),
    ...((from || to) && {
      date: { ...(from && { $gte: from }), ...(to && { $lte: to }) },
    }),
    ...(issues && { issueId: { $in: issues } }),
  };
}
