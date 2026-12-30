import { can, requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { trackingDisabled } from "./time-tracking.errors";
import { TimeTrackingService } from "./time-tracking.service";

// The service of the request's organisation, once the guard let the viewer in
// and the organisation tracks time.
export async function scoped(ctx: Context) {
  const { mongo, tenant } = await requirePermission(ctx, "time:write");
  if (!tenant.timeTracking) throw trackingDisabled();
  const organisationId = tenant._id.toHexString();
  return new TimeTrackingService(mongo, {
    viewerId: requireViewer(ctx).id,
    organisationId,
    timeZone: tenant.timeZone,
    manages: await can(ctx, "time:manage"),
    isMember: async (accountId) =>
      (await ctx.services.roleOf(organisationId, accountId)) !== null,
  });
}
