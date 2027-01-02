import type { Resolvers } from "@/generated/graphql/resolvers";
import { can, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { localeOfRequest } from "../../i18n/locale";
import { dataLoaders } from "../data-loaders";
import { ownTimer, reading, scoped } from "./time-tracking.resolver-support";
import { redactedChanges, remainingSeconds } from "./time-tracking.rules";

// The ticket of a row of a report, batched.
const issueOfRow = (row: { issueId: string }, _: unknown, ctx: Context) =>
  dataLoaders(ctx).issues.byId.load(row.issueId);

export const timeTrackingResolvers: Resolvers = {
  Query: {
    myTimer: async (_, __, ctx) => (await ownTimer(ctx)).mine(),
    timeEntries: async (_, args, ctx) =>
      (await reading(ctx)).reports.list(args),
    timeSummary: async (_, { filter }, ctx) =>
      (await reading(ctx)).reports.summary(filter),
    timeSummaryGroups: async (_, { filter, groupBy }, ctx) =>
      (await reading(ctx)).groups.summary(filter, groupBy),
    myWeek: async (_, { date }, ctx) => (await reading(ctx)).reports.week(date),
    timeCsv: async (_, { filter, groupBy }, ctx) =>
      (await reading(ctx)).exports.csv(filter, localeOfRequest(), groupBy),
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
  TimeSummaryRow: { issue: issueOfRow },
  TimeGroup: {
    person: (group, _, ctx) =>
      group.groupBy === "person"
        ? dataLoaders(ctx).timeTracking.members.load(group.groupId)
        : null,
    project: (group, _, ctx) =>
      group.groupBy === "project"
        ? dataLoaders(ctx).projects.byId.load(group.groupId)
        : null,
  },
  TimeWeekRow: { issue: issueOfRow },
  TimeWeekSuggestion: { issue: issueOfRow },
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
