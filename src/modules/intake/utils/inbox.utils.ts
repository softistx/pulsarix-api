import { ObjectId } from "mongodb";
import { invalid } from "../../../core/shared/errors";
import { wordsFilter } from "../../../core/shared/search-words";
import type { ClientReportDocument, ReportState } from "../models";

// The team's organisation-wide list of requests (A25).

// What the list narrows to. A field left out or empty does not narrow.
export interface InboxFilter {
  states?: readonly ReportState[] | null | undefined;
  types?:
    | readonly NonNullable<ClientReportDocument["type"]>[]
    | null
    | undefined;
  text?: string | null | undefined;
  clientWaiting?: boolean | null | undefined;
  toHandle?: boolean | null | undefined;
}

// The requests that come first: a reporter waits for the team, or nobody has
// decided yet.
export const FIRST_GROUP = {
  $or: [{ clientWaiting: true }, { state: "new" }],
} as const;
export const SECOND_GROUP = { $nor: FIRST_GROUP.$or } as const;

export const inFirstGroup = (
  report: Pick<ClientReportDocument, "clientWaiting" | "state">,
) => report.clientWaiting === true || report.state === "new";

// The Mongo filter of a project (all of them when `projectId` is null) and of
// the narrowing, group left out.
export function inboxFilter(
  projectId: ObjectId | null,
  filter: InboxFilter | null | undefined,
): Record<string, unknown>[] {
  // Erased requests are gone from the inbox and its counts.
  const all: Record<string, unknown>[] = [{ erasedAt: null }];
  if (projectId) all.push({ projectId });
  if (filter?.states?.length) all.push({ state: { $in: [...filter.states] } });
  if (filter?.types?.length) all.push({ type: { $in: [...filter.types] } });
  if (filter?.clientWaiting === true) all.push({ clientWaiting: true });
  if (filter?.clientWaiting === false)
    all.push({ clientWaiting: { $ne: true } });
  if (filter?.toHandle === true) all.push({ ...FIRST_GROUP });
  const text = filter?.text?.trim();
  if (text) {
    const words = wordsFilter(text, ["title", "description", "reporterName"]);
    if (words) all.push(words);
  }
  return all;
}

export type InboxSort = "newest" | "oldest";

export interface InboxGroup {
  filter: object;
  has: (
    report: Pick<ClientReportDocument, "clientWaiting" | "state">,
  ) => boolean;
}

// The groups the list reads one after the other: replies first when listing
// what to handle, one single group for the plain oldest-first list.
export function inboxGroups(
  sort: InboxSort,
  toHandle: boolean,
): [InboxGroup, InboxGroup?] {
  if (toHandle) {
    const waiting = (r: { clientWaiting?: boolean }) =>
      r.clientWaiting === true;
    return [
      { filter: { clientWaiting: true }, has: waiting },
      {
        filter: { clientWaiting: { $ne: true } },
        has: (r) => !waiting(r),
      },
    ];
  }
  if (sort === "oldest") return [{ filter: {}, has: () => true }];
  return [
    { filter: FIRST_GROUP, has: inFirstGroup },
    { filter: SECOND_GROUP, has: (r) => !inFirstGroup(r) },
  ];
}

// A page cursor: the group the last request was in (a first, b second) and
// its id.
export const cursorOf = (
  report: ClientReportDocument,
  first: InboxGroup["has"] = inFirstGroup,
) => `${first(report) ? "a" : "b"}:${report.id}`;

export function parseCursor(after: string | null | undefined): {
  group: "a" | "b";
  id: ObjectId | null;
} {
  if (!after) return { group: "a", id: null };
  // The former cursor (a plain id): an inbox left open during the deploy
  // starts again from the first page.
  if (/^[0-9a-f]{24}$/.test(after)) return { group: "a", id: null };
  const match = /^([ab]):([0-9a-f]{24})$/.exec(after);
  if (!match) {
    throw invalid([{ path: "after", code: "validation.errors.invalid" }]);
  }
  return {
    group: match[1] as "a" | "b",
    id: new ObjectId(match[2]),
  };
}
