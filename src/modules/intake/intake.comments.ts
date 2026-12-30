import type { ObjectId } from "mongodb";
import type { ClientEntry, CommentSource } from "../comments/public";
import {
  reportsOfIssue,
  reportsOfIssues,
} from "./services/linked-reports.service";

// The messages the list shows: the reporter's own, an erased one left out.
const SHOWN = { side: { $ne: "team" }, erasedAt: null } as const;

// What a reporter wrote, as the team reads it on the issue: one read-only
// `source: CLIENT` entry per message, built here and never stored a second
// time (registered in module.ts). The messages of every report linked to the
// issue show, a linked duplicate's included; an erased one does not, and neither
// does a reply the team wrote on a request's page (`side: "team"`, A25).
const entries: CommentSource["entries"] = async (
  mongo,
  { issueId, after, limit },
) => {
  const reports = await reportsOfIssue(mongo, issueId);
  if (reports.length === 0) return [];
  const byId = new Map(
    reports.map((report) => [report._id.toHexString(), report]),
  );
  const messages = await mongo.db.clientReportMessages.findMany({
    filter: {
      reportId: { $in: reports.map((report) => report._id) },
      ...SHOWN,
      ...(after && { _id: { $gt: after } }),
    },
    sort: { _id: 1 },
    limit,
  });
  return messages.map((message): ClientEntry => {
    const report = byId.get(message.reportId.toHexString());
    return {
      id: message.id,
      _id: message._id,
      issueId,
      authorId: null,
      body: message.body,
      mentionIds: [],
      public: false,
      editedAt: null,
      createdAt: message.createdAt,
      updatedAt: message.updatedAt,
      source: "CLIENT",
      reportId: message.reportId.toHexString(),
      reporterName: report?.reporterName ?? null,
    };
  });
};

// The same messages counted for many issues: the reports once, then one
// grouped read of their messages.
const counts: CommentSource["counts"] = async (mongo, issueIds) => {
  const reports = await reportsOfIssues(mongo, issueIds);
  const ids = [...reports.values()].flat().map((report) => report._id);
  if (ids.length === 0) return new Map();
  const rows = await mongo.db.clientReportMessages.raw
    .aggregate<{ _id: ObjectId; count: number }>([
      { $match: { reportId: { $in: ids }, ...SHOWN } },
      { $group: { _id: "$reportId", count: { $sum: 1 } } },
    ])
    .toArray();
  const perReport = new Map(
    rows.map((row) => [row._id.toHexString(), row.count]),
  );
  return new Map(
    [...reports].map(([issueId, linked]) => [
      issueId,
      linked.reduce((sum, report) => sum + (perReport.get(report.id) ?? 0), 0),
    ]),
  );
};

export const clientMessages: CommentSource = { entries, counts };
