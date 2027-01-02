import { defineModule } from "@softistx/alxia-modules";
import { toObjectId } from "@softistx/mongo";
import { defineCodes } from "../../i18n/define-codes";
import { registerIssueChange, registerIssueRemoval } from "../issues/public";
import { issueHoldsTime } from "./time-tracking.errors";
import timeTrackingTypeDefs from "./time-tracking.graphqls" with {
  type: "text",
};
import { runningTimers, timeEntries } from "./time-tracking.model";
import { timeTrackingResolvers } from "./time-tracking.resolver";

// Time is never lost with its issue: an issue that holds some is not deleted
// (inside the deleting transaction, which the refusal rolls back).
registerIssueRemoval(async (mongo, issueId) => {
  const held = await mongo.db.timeEntries.exists({
    issueId: toObjectId(issueId),
  });
  if (held) throw issueHoldsTime();
  // A timer holds no time yet: it goes with the issue.
  await mongo.db.runningTimers.deleteMany({ issueId: toObjectId(issueId) });
});

// An issue that changes project takes its entries, in the same transaction.
registerIssueChange(async (mongo, { verb, issue, changes }) => {
  if (verb === "created" || verb === "deleted") return undefined;
  if (!changes.some((change) => change.field === "projectId")) return undefined;
  await mongo.db.timeEntries.updateMany(
    { issueId: issue._id },
    { $set: { projectId: issue.projectId } },
  );
  return undefined;
});

// The time logged on issues, and who may read, log and manage it.
export const timeTrackingModule = defineModule({
  name: "time-tracking",
  dependsOn: [
    "access",
    "organisations",
    "members",
    "projects",
    "issues",
    "notifications",
  ],
  collections: { timeEntries, runningTimers },
  typeDefs: [timeTrackingTypeDefs],
  resolvers: timeTrackingResolvers as never,
  permissions: ["time:read", "time:write", "time:manage"],
  defaultGrants: {
    admin: ["time:read", "time:write", "time:manage"],
    member: ["time:read", "time:write"],
    viewer: ["time:read"],
  },
  codes: defineCodes("time-tracking", [
    "disabled",
    "entry-not-found",
    "future-date",
    "unknown-member",
    "issue-holds-time",
    "same-issue",
    "stale-version",
    "no-timer",
    "too-many-tickets",
  ]),
});
