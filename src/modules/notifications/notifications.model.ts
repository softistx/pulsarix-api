import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { accountId, actors } from "../../core/shared/actors";

// Why a member is told, strongest first: a mention beats an assignment, which
// beats a change to an issue they watch; `clientReplied` (a reporter wrote in
// the thread of a client report of the issue) is told to its assignee and
// watchers. `newRequest` (a request arrived through a form) is about a client
// report, not an issue. `timeLogged`: someone logged time for the member.
// `timerRunning`: the member's own timer has run for 10 hours.
export const notificationKind = z.enum([
  "mention",
  "assigned",
  "watchedChange",
  "clientReplied",
  "clientResolved",
  "clientReopened",
  "automation",
  "newRequest",
  "timeLogged",
  "timerRunning",
]);
export type NotificationKind = z.infer<typeof notificationKind>;

// A member's notification, in the organisation's database. One event gives one
// row per recipient: `dedupeKey` is `mention:<comment id>` for a mention (an
// edit that keeps a mention does not tell its member again) and
// `activity:<activity id>` for the rest (`report:<report id>` for a new
// request), unique per recipient. The issue's key and title are copied so that
// the row reads after the issue is gone. A new request has no issue: the issue
// fields are null, `reportId`, `reportTitle` and `projectName` say what it is
// about, and its `actorId` is the system (no member did it). `readAt`
// is when the member read it; `digestedAt` is when the former
// e-mail digest carried it: nothing reads or writes it now, kept as data is
// never deleted.
// The row is also the outbox of the notice centre (@softistx/notify): after the
// commit it is handed over (the notice takes the row's id), `handedAt` marking
// it done and `claimedAt` being who works on it now (services/hand-over).
export const notifications = defineCollection({
  name: "notifications",
  schema: z.object({
    _id: id(),
    recipientId: accountId,
    kind: notificationKind,
    // Null when no journalled change set it off (a scheduled automation).
    activityId: objectId().nullable(),
    projectId: objectId(),
    issueId: objectId().nullable().default(null),
    issueKey: z.string().nullable().default(null),
    issueTitle: z.string().nullable().default(null),
    reportId: objectId().nullable().default(null),
    reportTitle: z.string().nullable().default(null),
    projectName: z.string().nullable().default(null),
    actorId: accountId,
    commentId: objectId().nullable().default(null),
    dedupeKey: z.string(),
    readAt: z.date().nullable().default(null),
    digestedAt: z.date().nullable().default(null),
    handedAt: z.date().nullable().default(null),
    claimedAt: z.date().nullable().default(null),
  }),
  timestamps: true,
  actors,
  indexes: [
    {
      key: { recipientId: 1, dedupeKey: 1 },
      unique: true,
      name: "notifications_recipientIdDedupeKeyUnique",
    },
    {
      key: { recipientId: 1, readAt: 1, _id: -1 },
      name: "notifications_inbox",
    },
    {
      // The sweep reads the rows not yet handed over, oldest first.
      key: { createdAt: 1 },
      partialFilterExpression: { handedAt: { $type: "null" } },
      name: "notifications_handOver",
    },
  ],
});
export type NotificationDocument = ReadDocumentOf<typeof notifications>;
