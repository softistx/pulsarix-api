import { defineModule } from "@softistx/alxia-modules";
import { toObjectId } from "@softistx/mongo";
import { registerCurrencyLock } from "../../core/organisations";
import { defineCodes } from "../../i18n/define-codes";
import { registerBillableTime } from "../billing/public";
import { registerIssueChange, registerIssueRemoval } from "../issues/public";
import { billableTimeEntries } from "./time-tracking.billable";
import { entryBilled, issueHoldsTime } from "./time-tracking.errors";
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

registerBillableTime(billableTimeEntries);

// A rate frozen on an entry, or a billing that locks one, is in the
// organisation's currency, which then cannot change.
registerCurrencyLock((mongo) =>
  mongo.db.timeEntries.exists({
    $or: [{ rate: { $ne: null } }, { billingId: { $ne: null } }],
  }),
);

// An issue that changes project takes its entries, in the same transaction;
// one with billed time stays (the refusal rolls the change back).
registerIssueChange(async (mongo, { verb, issue, changes }) => {
  if (verb === "created" || verb === "deleted") return undefined;
  if (!changes.some((change) => change.field === "projectId")) return undefined;
  const billed = await mongo.db.timeEntries.exists({
    issueId: issue._id,
    billingId: { $ne: null },
  });
  if (billed) throw entryBilled();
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
    "projects",
    "issues",
    "notifications",
    "billing",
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
    "entry-billed",
  ]),
});
