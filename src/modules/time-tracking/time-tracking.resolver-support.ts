import type { ObjectId } from "mongodb";
import {
  can,
  requireMember,
  requirePermission,
  requireViewer,
} from "../../core/access";
import type { Context } from "../../http/context";
import {
  TimerService,
  type TimeTrackingMongo,
  TimeTrackingService,
} from "./services";
import { trackingDisabled } from "./time-tracking.errors";

interface Scope {
  mongo: TimeTrackingMongo;
  tenant: { _id: ObjectId; timeZone: string };
}

// The services of the request's organisation for the viewer.
async function services(ctx: Context, { mongo, tenant }: Scope) {
  const organisationId = tenant._id.toHexString();
  const writer = {
    viewerId: requireViewer(ctx).id,
    organisationId,
    timeZone: tenant.timeZone,
    manages: await can(ctx, "time:manage"),
    isMember: async (accountId: string) =>
      (await ctx.services.roleOf(organisationId, accountId)) !== null,
  };
  const entries = new TimeTrackingService(mongo, writer);
  return { entries, timer: new TimerService(mongo, entries, writer) };
}

// What logs time: the guard let the viewer in and the organisation tracks it.
export async function scoped(ctx: Context) {
  const scope = await requirePermission(ctx, "time:write");
  if (!scope.tenant.timeTracking) throw trackingDisabled();
  return services(ctx, scope);
}

// The viewer's own timer, read or discarded: membership is enough, so that a
// timer is never stuck behind a lost right or the option switched off.
export async function ownTimer(ctx: Context) {
  return (await services(ctx, await requireMember(ctx))).timer;
}
