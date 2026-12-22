import type { ObjectId } from "mongodb";
import type { PublicState } from "../../projects/public";
import { REQUEST_FILES_PATH } from "../intake.http";
import type { ClientReportDocument } from "../models";
import { canReopenAt, settledAt } from "../rules/requests.rules";
import { summaryOf, thumbnailUrl } from "../utils/request-views.utils";
import { handlersOf, type PublicHandler } from "./handler.service";
import { eventsOf, type RequestEvent } from "./request-events.service";
import type { Scope } from "./requests-session.service";
import { publicStatesOf, unreadOf } from "./requests-state.service";
import type { PublicIntake } from "./submit.service";
import { ownedReport, readThread } from "./thread.service";

// What the reporter reads: one request with its thread (the list of their
// requests is in services/requests-list.service.ts).

// A reporter's lists hold their 500 newest requests.
const MAX_REQUESTS = 500;

export interface RequestSummary {
  id: string;
  title: string;
  publicState: PublicState;
  impact: ClientReportDocument["impact"];
  type: ClientReportDocument["type"];
  createdAt: string;
  declineReason: string | null;
  // A one-line preview of the description; null when it is empty.
  excerpt: string | null;
  unread: number;
  // Who handles it: a member by first name, else the organisation.
  handler: PublicHandler;
}

export const reportsOf = (session: Scope) =>
  session.mongo.db.clientReports.findMany({
    filter: {
      widgetKeyId: session.reporter.keyId,
      reporterKey: session.reporter.reporterKey,
      erasedAt: null,
    },
    sort: { _id: -1 },
    limit: MAX_REQUESTS,
  });

export interface RequestMessage {
  id: string;
  from: "reporter" | "team";
  body: string;
  at: string;
  files: { id: string; name: string; thumbnailUrl: string | null }[];
}

export interface RequestDetail extends RequestSummary {
  description: string;
  thread: RequestMessage[];
  // The messages and the system events, interleaved, oldest first.
  timeline: (RequestMessage | RequestEvent)[];
  // The files the report was sent with.
  files: { id: string; name: string; thumbnailUrl: string | null }[];
  canReply: boolean;
  canReopen: boolean;
  resolvedAt: string | null;
  emailsOn: boolean;
}

// One request with its thread (the reporter's messages and files, and the
// team's public replies), never anyone else's.
export async function requestOf(
  intake: PublicIntake,
  session: Scope,
  id: string,
): Promise<RequestDetail> {
  const report = await ownedReport(session.mongo, session.reporter, id);
  return detailOf(intake, session, report, REQUEST_FILES_PATH);
}

// The same for a report already found (the tracking page's), its thumbnails
// under `path`.
export async function detailOf(
  intake: PublicIntake,
  session: Scope,
  report: ClientReportDocument,
  path: string,
): Promise<RequestDetail> {
  const { mongo } = session;
  const [states, unread, thread, files, handlers, events] = await Promise.all([
    publicStatesOf(mongo, [report]),
    unreadOf(mongo, [report]),
    readThread(mongo, report),
    mongo.db.clientReportFiles.findMany({
      filter: {
        reportId: report._id,
        state: { $in: ["quarantined", "released"] },
        role: { $ne: "reply" },
      },
      sort: { _id: 1 },
    }),
    handlersOf(mongo, session.handlers, [report]),
    eventsOf(mongo, session.handlers, report),
  ]);
  const state = states.get(report.id) ?? "received";
  const settled = settledAt(report, state);
  const messages: RequestMessage[] = thread.map((entry) => ({
    id: entry.id,
    from: entry.from,
    body: entry.body,
    at: entry.at.toISOString(),
    files: entry.files.map((file) => ({
      id: file.id,
      name: file.name,
      thumbnailUrl: thumbnailUrl(path, file),
    })),
  }));
  const handler = handlers.get(report.id) as PublicHandler;
  return {
    ...summaryOf(report, state, unread.get(report.id) ?? 0, handler),
    description: report.description,
    thread: messages,
    timeline: [...messages, ...events].sort((a, b) => a.at.localeCompare(b.at)),
    files: files.map((file) => ({
      id: file.id,
      name: file.fileName,
      thumbnailUrl: thumbnailUrl(path, {
        id: file.id,
        thumbnail: file.previewKey !== null && file.mime !== "application/pdf",
      }),
    })),
    canReply: state !== "declined",
    canReopen: canReopenAt(settled, intake.now()),
    resolvedAt: report.resolvedByReporterAt?.toISOString() ?? null,
    emailsOn: report.emailsOff !== true,
  };
}

// The summary of one request, as the marks answer with.
export async function summaryOfOwned(
  session: Scope,
  id: ObjectId,
): Promise<RequestSummary> {
  const report = await session.mongo.db.clientReports.findById(id);
  if (!report) throw new Error("the request vanished");
  const [states, unread, handlers] = await Promise.all([
    publicStatesOf(session.mongo, [report]),
    unreadOf(session.mongo, [report]),
    handlersOf(session.mongo, session.handlers, [report]),
  ]);
  return summaryOf(
    report,
    states.get(report.id) ?? "received",
    unread.get(report.id) ?? 0,
    handlers.get(report.id) as PublicHandler,
  );
}
