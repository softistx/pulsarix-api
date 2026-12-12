import { ObjectId } from "mongodb";
import { publicStateOfStatus } from "../../projects/public";
import type { ClientReportDocument } from "../models";
import { type EventState, type RawEvent, replayEvents } from "../rules";
import { declineReasonShown } from "../utils/reports.utils";
import {
  type HandlerSource,
  handlerOf,
  journalOf,
  type PublicHandler,
} from "./handler.service";
import { linkedIssueIds } from "./linked-reports.service";
import type { IntakeMongo } from "./submit.service";

// The system events of a request's thread (plan §19): the public side of what
// happened to it, interleaved with the messages by the widget. Derived from
// the activity journal of the linked issues and the report's own marks, so
// nothing is stored twice and a past request has its events too.

export interface RequestEvent {
  id: string;
  kind: "HANDLED" | "STATE";
  at: string;
  // The handler a HANDLED event names.
  handler: PublicHandler | null;
  // The state a STATE event moves to.
  state: EventState | null;
  // The decline reason, when the team made it public.
  reason: string | null;
}

// The events of one request, oldest first.
export async function eventsOf(
  mongo: IntakeMongo,
  source: HandlerSource,
  report: ClientReportDocument,
): Promise<RequestEvent[]> {
  const issueIds = (await linkedIssueIds(mongo, [report])).get(report.id) ?? [];
  const rows = await journalOf(mongo, issueIds, ["assigneeId", "statusId"]);
  const statusIds = new Set<string>();
  for (const row of rows) {
    for (const change of row.changes) {
      if (change.field === "statusId" && change.to) statusIds.add(change.to);
    }
  }
  const valid = [...statusIds].filter((id) => /^[0-9a-f]{24}$/.test(id));
  const statuses = valid.length
    ? await mongo.db.statuses.findMany({
        filter: { _id: { $in: valid.map((id) => new ObjectId(id)) } },
        limit: valid.length,
      })
    : [];
  const raw: RawEvent[] = replayEvents(
    { ...report, declineReason: declineReasonShown(report) },
    rows,
    new Map(statuses.map((status) => [status.id, publicStateOfStatus(status)])),
  );
  const accounts = [
    ...new Set(
      raw.flatMap((event) =>
        event.kind === "handled" && event.accountId ? [event.accountId] : [],
      ),
    ),
  ];
  const profiles = source.profiles
    ? await source.profiles.profiles(accounts)
    : new Map();
  return Promise.all(
    raw.map(async (event, index) => ({
      id: `${event.at.getTime()}-${index}`,
      kind:
        event.kind === "handled" ? ("HANDLED" as const) : ("STATE" as const),
      at: event.at.toISOString(),
      handler:
        event.kind === "handled"
          ? await handlerOf(source, event.accountId, profiles)
          : null,
      state: event.kind === "state" ? event.state : null,
      reason: event.kind === "state" ? event.reason : null,
    })),
  );
}
