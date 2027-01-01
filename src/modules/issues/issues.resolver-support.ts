import { startOfDayIn } from "@softistx/alxia";
import { requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { IssuesService, RoadmapService } from "./services";

export type Permission = "issue:read" | "issue:write" | "issue:delete";

// The service of the request's organisation, once the guard let the viewer in.
export async function scoped(ctx: Context, permission: Permission) {
  const { mongo, tenant } = await requirePermission(ctx, permission);
  const viewerId = requireViewer(ctx).id;
  return {
    viewerId,
    startOfToday: () => startOfDayIn(tenant.timeZone, new Date()),
    mongo,
    roadmap: new RoadmapService(mongo),
    issues: new IssuesService(
      mongo,
      async (accountId) =>
        (await ctx.services.roleOf(tenant._id.toHexString(), accountId)) !==
        null,
      viewerId,
      tenant._id.toHexString(),
      tenant.timeZone,
      () => ctx.services.roleOf(tenant._id.toHexString(), viewerId),
    ),
  };
}
