import { invalid } from "../../../core/shared/errors";
import type { ClientReportDocument } from "../models";
import { matches, type RequestFilter } from "../rules/requests.rules";
import { sumOf } from "../utils/counts.utils";
import { cursorKey, cursorOf } from "../utils/request-cursor.utils";
import { summaryOf } from "../utils/request-views.utils";
import { handlersOf, type PublicHandler } from "./handler.service";
import { type RequestSummary, reportsOf } from "./requests-read.service";
import type { Session } from "./requests-session.service";
import { publicStatesOf, unreadOf } from "./requests-state.service";

// What the reporter reads: the list of their requests, a page at a time.
const DEFAULT_PAGE = 20;
const MAX_PAGE = 50;

export interface MyRequests {
  nodes: RequestSummary[];
  counts: { open: number; resolved: number; declined: number; all: number };
  // The team's public replies the reporter has not read, over every request.
  unread: number;
  emailsOn: boolean;
  endCursor: string | null;
  hasNextPage: boolean;
}

// The reporter's requests: unread ones first, then newest first, each page
// starting after the request `after`; the counts are over all of them.
export async function myRequests(
  session: Session,
  args: {
    filter?: RequestFilter | null;
    first?: number | null;
    after?: string | null;
  },
): Promise<MyRequests> {
  const first = args.first ?? DEFAULT_PAGE;
  if (!Number.isInteger(first) || first < 1 || first > MAX_PAGE) {
    throw invalid([{ path: "first", code: "validation.errors.out-of-range" }]);
  }
  const reports = await reportsOf(session);
  const [states, unread] = await Promise.all([
    publicStatesOf(session.mongo, reports),
    unreadOf(session.mongo, reports),
  ]);
  const stateOf = (report: ClientReportDocument) =>
    states.get(report.id) ?? "received";
  const counts = { open: 0, resolved: 0, declined: 0, all: reports.length };
  for (const report of reports) {
    const state = stateOf(report);
    if (state === "resolved") counts.resolved += 1;
    else if (state === "declined") counts.declined += 1;
    else counts.open += 1;
  }
  const wanted = reports.filter((report) =>
    matches(args.filter ?? "OPEN", stateOf(report)),
  );
  const isUnread = (report: ClientReportDocument) =>
    (unread.get(report.id) ?? 0) > 0;
  const position = new Map(reports.map((report, index) => [report.id, index]));
  // Unread first, then the list's own order. A page ends at the position its
  // last request had, kept in the cursor with its group: a request that is
  // read (or gets a reply) between two pages moves group, and the cursor
  // still points where it was. Such a request may show a second time, in the
  // read group, but is never skipped: kept as it is (a stateless cursor; a
  // repeat is harmless, a gap would hide a request).
  const keyOf = (report: ClientReportDocument) =>
    (isUnread(report) ? 0 : reports.length) + (position.get(report.id) ?? 0);
  const ordered = wanted.toSorted((a, b) => keyOf(a) - keyOf(b));
  const from = cursorKey(
    args.after,
    position,
    reports.length,
    (id) => (unread.get(id) ?? 0) > 0,
  );
  const rest = ordered.filter(
    (report) => keyOf(report) > from.key && report.id !== from.id,
  );
  const page = rest.slice(0, first);
  const handlers = await handlersOf(session.mongo, session.handlers, page);
  const last = page.at(-1);
  const hasNextPage = rest.length > first;
  return {
    nodes: page.map((report) =>
      summaryOf(
        report,
        stateOf(report),
        unread.get(report.id) ?? 0,
        handlers.get(report.id) as PublicHandler,
      ),
    ),
    counts,
    unread: sumOf(unread.values()),
    emailsOn: !reports.some((report) => report.emailsOff === true),
    endCursor: hasNextPage && last ? cursorOf(last.id, isUnread(last)) : null,
    hasNextPage,
  };
}
