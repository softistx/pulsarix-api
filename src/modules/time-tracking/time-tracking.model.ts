import {
  defineCollection,
  id,
  objectId,
  type ReadDocumentOf,
} from "@softistx/mongo";
import { z } from "zod";
import { accountId, actors } from "../../core/shared/actors";

export const timeEntrySource = z.enum(["manual", "timer"]);

// Time spent on an issue, in the organisation's database, never inside the
// issue. `accountId` is whose time it is, `loggedBy` who wrote it down, `date`
// a day (YYYY-MM-DD) in the organisation's time zone. `projectId` follows the
// issue's.
export const timeEntries = defineCollection({
  name: "timeEntries",
  schema: z.object({
    _id: id(),
    issueId: objectId(),
    projectId: objectId(),
    accountId,
    loggedBy: accountId,
    date: z.iso.date(),
    durationSeconds: z.number().int().min(60).max(86_400),
    note: z.string().max(2000).nullable().default(null),
    source: timeEntrySource.default("manual"),
    // The sender's (`loggedBy`) key of one saving; absent without one.
    idempotencyKey: z.string().min(8).max(64).optional(),
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    { key: { issueId: 1 }, name: "timeEntries_issueId" },
    // The lists page along (date, _id), whole or narrowed to people or projects.
    { key: { date: 1, _id: 1 }, name: "timeEntries_dateId" },
    {
      key: { accountId: 1, date: 1, _id: 1 },
      name: "timeEntries_accountIdDateId",
    },
    {
      key: { projectId: 1, date: 1, _id: 1 },
      name: "timeEntries_projectIdDateId",
    },
    {
      key: { loggedBy: 1, idempotencyKey: 1 },
      name: "timeEntries_loggedByIdempotencyKey_unique",
      unique: true,
      partialFilterExpression: { idempotencyKey: { $exists: true } },
    },
  ],
});
export type TimeEntryDocument = ReadDocumentOf<typeof timeEntries>;

export type TimeEntrySource = z.infer<typeof timeEntrySource>;

// A timer that runs: it holds no time until it is stopped. The unique index
// keeps one per person in the organisation's database.
export const runningTimers = defineCollection({
  name: "runningTimers",
  schema: z.object({
    _id: id(),
    issueId: objectId(),
    accountId,
    startedAt: z.date(),
    // When its owner was told it has run long: once per timer.
    remindedAt: z.date().nullable().default(null),
  }),
  indexes: [
    {
      key: { accountId: 1 },
      name: "runningTimers_accountId",
      unique: true,
    },
    { key: { issueId: 1 }, name: "runningTimers_issueId" },
    {
      key: { remindedAt: 1, startedAt: 1 },
      name: "runningTimers_remindedAtStartedAt",
    },
  ],
});

export type RunningTimerDocument = z.infer<typeof runningTimers.schema>;
