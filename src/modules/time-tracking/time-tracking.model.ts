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
  }),
  timestamps: true,
  optimisticLock: true,
  actors,
  indexes: [
    { key: { issueId: 1 }, name: "timeEntries_issueId" },
    { key: { accountId: 1, date: 1 }, name: "timeEntries_accountIdDate" },
    { key: { projectId: 1, date: 1 }, name: "timeEntries_projectIdDate" },
  ],
});
export type TimeEntryDocument = ReadDocumentOf<typeof timeEntries>;
