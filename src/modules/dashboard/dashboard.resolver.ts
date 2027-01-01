import { dayIn, startOfDayIn } from "@softistx/alxia";
import type { Resolvers } from "@/generated/graphql/resolvers";
import {
  can,
  requireMember,
  requirePermission,
  requireViewer,
} from "../../core/access";
import { viewerNotices } from "../notifications/public";
import {
  assignedPage,
  DEFAULT_FIRST,
  DEFAULT_LATEST,
  dashboardParent,
  inboxOf,
  projectFigures,
  triageBacklog,
} from "./services";

export const dashboardResolvers: Resolvers = {
  Query: {
    dashboard: async (_, __, ctx) => {
      const { mongo, tenant } = await requireMember(ctx);
      const now = new Date();
      return dashboardParent({
        mongo: mongo as never,
        viewerId: requireViewer(ctx).id,
        timeZone: tenant.timeZone,
        today: dayIn(tenant.timeZone, now),
        startOfToday: startOfDayIn(tenant.timeZone, now),
      });
    },
  },
  Dashboard: {
    assigned: async (parent, { first, after, filter, sort }, ctx) => {
      await requirePermission(ctx, "issue:read");
      return assignedPage(parent, first ?? DEFAULT_FIRST, after, {
        filter,
        sort,
      }) as never;
    },
    inbox: async (_, { latest }, ctx) =>
      inboxOf(await viewerNotices(ctx), latest ?? DEFAULT_LATEST) as never,
    projects: async (parent, _, ctx) => {
      await requirePermission(ctx, "project:read");
      await requirePermission(ctx, "issue:read");
      return projectFigures(parent);
    },
    triage: async (parent, _, ctx) =>
      (await can(ctx, "issue:write")) ? triageBacklog(parent) : null,
  },
};
