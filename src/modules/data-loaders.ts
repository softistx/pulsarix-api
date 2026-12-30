import { can, requirePermission, requireViewer } from "../core/access";
import type { Context } from "../http/context";
import { attachmentsLoaders } from "./attachments/attachments.data-loader";
import { automationsLoaders } from "./automations/automations.data-loader";
import { commentsLoaders } from "./comments/comments.data-loader";
import { fieldsLoaders } from "./fields/fields.data-loader";
import { formsLoaders } from "./forms/forms.data-loader";
import { intakeLoaders } from "./intake/data-loaders";
import { issuesLoaders } from "./issues/issues.data-loader";
import { linksLoaders } from "./links/links.data-loader";
import { projectsLoaders } from "./projects/projects.data-loader";
import { sprintsLoaders } from "./sprints/sprints.data-loader";
import { scoped as timeScoped } from "./time/public";
import { timeLoaders } from "./time/time.data-loader";
import { timeTrackingLoaders } from "./time-tracking/time-tracking.data-loader";
import { workflowLoaders } from "./workflow/workflow.data-loader";

// THE per-request loaders of the modules (DataLoader): built on first use for
// a request's context, never shared between requests, so a loader's cache
// never serves one viewer's data to another. Each loader runs its read guard
// itself, once per batch.
function build(ctx: Context) {
  return {
    projects: projectsLoaders(
      async () => (await requirePermission(ctx, "project:read")).mongo,
    ),
    issues: issuesLoaders(
      async () => (await requirePermission(ctx, "issue:read")).mongo,
    ),
    automations: automationsLoaders(
      async () => (await requirePermission(ctx, "project:read")).mongo,
    ),
    fields: fieldsLoaders(
      async () => (await requirePermission(ctx, "project:read")).mongo,
    ),
    forms: formsLoaders(
      async () => (await requirePermission(ctx, "project:read")).mongo,
    ),
    workflow: workflowLoaders(
      async () => (await requirePermission(ctx, "project:read")).mongo,
      async () => {
        const { tenant } = await requirePermission(ctx, "project:read");
        const viewerId = requireViewer(ctx).id;
        return ctx.services.roleOf(tenant._id.toHexString(), viewerId);
      },
    ),
    comments: commentsLoaders(async () =>
      (await can(ctx, "comment:read"))
        ? (await requirePermission(ctx, "comment:read")).mongo
        : null,
    ),
    attachments: attachmentsLoaders(async () =>
      (await can(ctx, "attachment:read"))
        ? (await requirePermission(ctx, "attachment:read")).mongo
        : null,
    ),
    links: linksLoaders(
      async () => (await requirePermission(ctx, "issue:read")).mongo,
    ),
    sprints: sprintsLoaders(
      async () => (await requirePermission(ctx, "sprint:read")).mongo,
    ),
    intake: intakeLoaders(
      async () => (await requirePermission(ctx, "issue:write")).mongo,
      async () => (await requirePermission(ctx, "issue:read")).mongo,
      async () => {
        if (!(await can(ctx, "intake:manage"))) return null;
        const { tenant, core, mongo } = await requirePermission(
          ctx,
          "intake:manage",
        );
        return { core, mongo, organisationId: tenant._id };
      },
      async () => {
        if (!(await can(ctx, "project:manage"))) return null;
        const { tenant, core } = await requirePermission(ctx, "project:manage");
        return { core, organisationId: tenant._id };
      },
    ),
    timeTracking: timeTrackingLoaders(async () => {
      if (!(await can(ctx, "time:read"))) return null;
      const { mongo, tenant } = await requirePermission(ctx, "time:read");
      if (!tenant.timeTracking) return null;
      return { mongo, viewerId: requireViewer(ctx).id };
    }),
    time: timeLoaders({
      totals: async () =>
        (await can(ctx, "time:read"))
          ? (await timeScoped(ctx, "time:read")).totals
          : null,
      timer: async () => {
        if (!(await can(ctx, "time:write"))) return null;
        const { tracking } = await timeScoped(ctx, "time:write");
        return () => tracking.runningTimer();
      },
    }),
  };
}

export type DataLoaders = ReturnType<typeof build>;

const perRequest = new WeakMap<Context, DataLoaders>();

export function dataLoaders(ctx: Context): DataLoaders {
  let loaders = perRequest.get(ctx);
  if (!loaders) {
    loaders = build(ctx);
    perRequest.set(ctx, loaders);
  }
  return loaders;
}
