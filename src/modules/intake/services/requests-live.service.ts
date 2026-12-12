import { ObjectId } from "mongodb";
import type { PublicState } from "../../projects/public";
import { handlersOf, type PublicHandler } from "./handler.service";
import { eventsOf, type RequestEvent } from "./request-events.service";
import { reportsOf } from "./requests-read.service";
import type { Session } from "./requests-session.service";
import { publicStatesOf, unreadOf } from "./requests-state.service";

// What the live stream of a reporter's requests reads.

export interface RequestUpdate {
  id: string;
  publicState: PublicState;
  unread: number;
  handler: PublicHandler;
  // The system events that happened since the stream last told this request
  // (or since it opened), oldest first.
  events: RequestEvent[];
}

// The unread count of each of the reporter's requests, read once when the
// stream opens and kept up as events come: an event about one request
// recounts that request alone (not every request of the reporter), and the
// total follows from the ledger.
export interface UnreadLedger {
  total(): number;
  // What the stream tells about one changed request, read from the database;
  // null when it is gone, erased or not the reporter's.
  update(id: string): Promise<{ update: RequestUpdate; total: number } | null>;
}

const sum = (counts: Iterable<number>) =>
  [...counts].reduce((total, n) => total + n, 0);

export async function openLedger(
  session: Session,
  opened: Date = new Date(),
): Promise<UnreadLedger> {
  // The newest event each request has told, the stream's opening before any.
  const told = new Map<string, number>();
  const reports = await reportsOf(session);
  const counts = new Map(await unreadOf(session.mongo, reports));
  return {
    total: () => sum(counts.values()),
    async update(id) {
      const _id = /^[0-9a-f]{24}$/.test(id) ? new ObjectId(id) : null;
      const report = _id
        ? await session.mongo.db.clientReports.findFirst({
            _id,
            widgetKeyId: session.reporter.keyId,
            reporterKey: session.reporter.reporterKey,
          })
        : null;
      if (!report || report.erasedAt) {
        counts.delete(id);
        return null;
      }
      const [states, unread, handlers, events] = await Promise.all([
        publicStatesOf(session.mongo, [report]),
        unreadOf(session.mongo, [report]),
        handlersOf(session.mongo, session.handlers, [report]),
        eventsOf(session.mongo, session.handlers, report),
      ]);
      counts.set(id, unread.get(id) ?? 0);
      const since = told.get(id) ?? opened.getTime();
      const fresh = events.filter((event) => Date.parse(event.at) > since);
      const newest = fresh.at(-1);
      if (newest) told.set(id, Date.parse(newest.at));
      return {
        update: {
          id,
          publicState: states.get(id) ?? "received",
          unread: unread.get(id) ?? 0,
          handler: handlers.get(id) as PublicHandler,
          events: fresh,
        },
        total: sum(counts.values()),
      };
    },
  };
}
