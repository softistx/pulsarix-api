import { requirePermission } from "../../core/access";
import type { Context } from "../../http/context";
import { AutomationsService } from "./automations.service";

// The service of the request's organisation, once the guard let the viewer in:
// `project:read` to read the runs, `project:manage` to write the rules.
export async function automations(
  ctx: Context,
  permission: "project:read" | "project:manage",
) {
  const { mongo, tenant } = await requirePermission(ctx, permission);
  return new AutomationsService(
    mongo,
    async (accountId) =>
      (await ctx.services.roleOf(tenant._id.toHexString(), accountId)) !== null,
  );
}
