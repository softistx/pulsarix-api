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
  type DashboardParent,
  DEFAULT_FIRST,
  DEFAULT_LATEST,
  dashboardParent,
  inboxOf,
  projectFigures,
  triageBacklog,
} from "./services";

// What a `ProjectFigures` row carries for its own fields.
interface Figures {
  parent: DashboardParent;
  project: { id: string };
}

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
  ProjectFigures: {
    sprint: async (figures, _, ctx) => {
      await requirePermission(ctx, "sprint:read");
      const { parent, project } = figures as unknown as Figures;
      return ((await parent.sprints()).get(project.id) ?? null) as never;
    },
    toTriage: async (figures, _, ctx) => {
      if (!(await can(ctx, "issue:write"))) return null;
      const { parent, project } = figures as unknown as Figures;
      return (await parent.newReports()).get(project.id) ?? 0;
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
      const figures = await projectFigures(parent);
      return figures.map((row) => ({ ...row, parent }));
    },
    triage: async (parent, _, ctx) =>
      (await can(ctx, "issue:write")) ? triageBacklog(parent) : null,
  },
};
