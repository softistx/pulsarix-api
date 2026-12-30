import type { Resolvers } from "@/generated/graphql/resolvers";
import { can, requireViewer } from "../../core/access";
import { dataLoaders } from "../data-loaders";
import { scoped } from "./time-tracking.resolver-support";
import { redactedChanges, remainingSeconds } from "./time-tracking.rules";

export const timeTrackingResolvers: Resolvers = {
  Mutation: {
    logTime: async (_, { issueId, input }, ctx) =>
      (await scoped(ctx)).log(issueId, input),
    updateTimeEntry: async (_, { id, input }, ctx) =>
      (await scoped(ctx)).update(id, input),
    deleteTimeEntry: async (_, { id }, ctx) => (await scoped(ctx)).remove(id),
    moveIssueTime: async (_, { fromIssueId, toIssueId }, ctx) =>
      (await scoped(ctx)).move(fromIssueId, toIssueId),
  },
  TimeEntry: {
    id: (entry) => entry.id,
    issueId: (entry) => entry.issueId.toHexString(),
    projectId: (entry) => entry.projectId.toHexString(),
  },
  Issue: {
    time: async (issue, _, ctx) => {
      const totals = await dataLoaders(ctx).timeTracking.totals.load(issue.id);
      if (!totals) return null;
      return {
        ...totals,
        remainingSeconds: remainingSeconds(
          issue.estimateHours,
          totals.ownSeconds,
        ),
      };
    },
  },
  Activity: {
    // The history is read by every member; another member's entry is not.
    changes: async (activity, _, ctx) => [
      ...redactedChanges(
        activity.changes,
        requireViewer(ctx).id,
        await can(ctx, "time:manage"),
      ),
    ],
  },
};
