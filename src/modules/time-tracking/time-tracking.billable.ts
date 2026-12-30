import type { BillableTime } from "../billing/public";
import type { TimeTrackingMongo } from "./time-tracking.types";

// The time billing prepares, locks and frees. An entry is locked while it
// holds a `billingId`; every other write of an entry refuses a locked one.
export const billableTimeEntries: BillableTime = {
  unbilled: (mongo, { projectIds, from, to, excludedIssueIds, limit }) =>
    (mongo as unknown as TimeTrackingMongo).db.timeEntries.findMany({
      filter: {
        projectId: { $in: projectIds },
        date: { $gte: from, $lte: to },
        issueId: { $nin: excludedIssueIds },
        billingId: null,
      },
      limit,
    }),

  async lock(mongo, ids, billingId) {
    return await (
      mongo as unknown as TimeTrackingMongo
    ).db.timeEntries.updateMany(
      { _id: { $in: ids }, billingId: null },
      { $set: { billingId } },
    );
  },

  async release(mongo, billingId) {
    await (mongo as unknown as TimeTrackingMongo).db.timeEntries.updateMany(
      { billingId },
      { $set: { billingId: null } },
    );
  },
};
