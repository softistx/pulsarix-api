import type { Resolvers } from "@/generated/graphql/resolvers";
import { can, requireViewer } from "../../core/access";
import { dataLoaders } from "../data-loaders";
import { ownTimer, scoped } from "./time-tracking.resolver-support";
import { redactedChanges, remainingSeconds } from "./time-tracking.rules";

export const timeTrackingResolvers: Resolvers = {
  Query: {
    myTimer: async (_, __, ctx) => (await ownTimer(ctx)).mine(),
  },
  Mutation: {
    startTimer: async (_, { issueId }, ctx) =>
      (await scoped(ctx)).timer.start(issueId, new Date()),
    stopTimer: async (_, { note }, ctx) =>
      (await scoped(ctx)).timer.stop(note, new Date()),
    discardTimer: async (_, __, ctx) => (await ownTimer(ctx)).discard(),
    logTime: async (_, { issueId, input }, ctx) =>
      (await scoped(ctx)).entries.log(issueId, input),
    updateTimeEntry: async (_, { id, input }, ctx) =>
      (await scoped(ctx)).entries.update(id, input),
    deleteTimeEntry: async (_, { id }, ctx) =>
      (await scoped(ctx)).entries.remove(id),
    moveIssueTime: async (_, { fromIssueId, toIssueId }, ctx) =>
      (await scoped(ctx)).entries.move(fromIssueId, toIssueId),
  },
  Timer: {
    id: (timer) => timer._id.toHexString(),
    issueId: (timer) => timer.issueId.toHexString(),
    issue: (timer, _, ctx) =>
      dataLoaders(ctx).issues.byId.load(timer.issueId.toHexString()),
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
