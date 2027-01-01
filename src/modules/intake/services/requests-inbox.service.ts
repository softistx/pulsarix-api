import type { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { idOrInvalid } from "../../../core/shared/ids";
import { projectNotFound } from "../../projects/public";
import type { IntakeMongo, ReportPage } from "../intake.types";
import type { ReportState } from "../models";
import {
  COUNT_ACCUMULATORS,
  countsOf,
  type RequestCounts,
} from "../utils/counts.utils";
import type { FormScope } from "../utils/form-scope.utils";
import {
  cursorOf,
  type InboxFilter,
  type InboxSort,
  inboxFilter,
  inboxGroups,
  parseCursor,
} from "../utils/inbox.utils";
import { MAX_PAGE } from "./reports.service";
import { formFilters } from "./requests-tabs.service";

// The team's inbox over the whole organisation (A25): every request of every
// project, or of one, for those who triage (the resolver's guard). By default
// requests a reporter waits on and new ones come first, then the others, each
// group newest first (utils/inbox.utils.ts, `inboxGroups`).

export interface InboxArgs {
  projectId?: string | null | undefined;
  filter?: (InboxFilter & FormScope) | null | undefined;
  // The former single-state argument, kept beside the filter.
  state?: ReportState | null | undefined;
  first?: number | null | undefined;
  after?: string | null | undefined;
  sort?: InboxSort | null | undefined;
}

export async function projectOf(
  mongo: IntakeMongo,
  projectId: string | null | undefined,
): Promise<ObjectId | null> {
  if (!projectId) return null;
  const id = idOrInvalid(projectId, "projectId");
  if (!(await mongo.db.projects.exists({ _id: id }))) throw projectNotFound();
  return id;
}

export async function listRequests(
  mongo: IntakeMongo,
  args: InboxArgs,
): Promise<ReportPage> {
  const limit = args.first ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE) {
    throw invalid([{ path: "first", code: "validation.errors.out-of-range" }]);
  }
  const project = await projectOf(mongo, args.projectId);
  const cursor = parseCursor(args.after);
  const states = [
    ...(args.filter?.states ?? []),
    ...(args.state ? [args.state] : []),
  ];
  const narrow = [
    ...inboxFilter(project, { ...args.filter, states }),
    ...(await formFilters(mongo, project, args.filter)),
  ];
  const sort = args.sort ?? "newest";
  const [head, tail] = inboxGroups(sort, args.filter?.toHandle === true);
  const oldest = sort === "oldest";
  const read = (group: object, from: ObjectId | null, size: number) =>
    mongo.db.clientReports.findMany({
      filter: {
        $and: [
          ...narrow,
          group,
          ...(from ? [{ _id: oldest ? { $gt: from } : { $lt: from } }] : []),
        ],
      },
      sort: { _id: oldest ? 1 : -1 },
      limit: size,
    });
  const first =
    cursor.group === "a" ? await read(head.filter, cursor.id, limit + 1) : [];
  const second =
    !tail || first.length > limit
      ? []
      : await read(
          tail.filter,
          cursor.group === "b" ? cursor.id : null,
          limit + 1 - first.length,
        );
  const found = [...first, ...second];
  const nodes = found.slice(0, limit);
  const last = nodes.at(-1);
  const hasNextPage = found.length > limit;
  return {
    nodes,
    endCursor: hasNextPage && last ? cursorOf(last, head.has) : null,
    hasNextPage,
  };
}

// How many requests are in each state, over the organisation or one project
// (narrowed by form when asked), and how many of them a reporter waits on.
export async function countRequests(
  mongo: IntakeMongo,
  projectId: string | null | undefined,
  scope?: FormScope,
): Promise<RequestCounts> {
  const project = await projectOf(mongo, projectId);
  const narrow = [
    ...inboxFilter(project, null),
    ...(await formFilters(mongo, project, scope)),
  ];
  const rows = (await mongo.db.clientReports.raw
    .aggregate([
      { $match: { $and: narrow } },
      { $group: { _id: "$state", ...COUNT_ACCUMULATORS } },
    ])
    .toArray()) as Array<{ _id: ReportState; count: number; waiting: number }>;
  return countsOf(
    rows.map(({ _id, count, waiting }) => ({ state: _id, count, waiting })),
  );
}
