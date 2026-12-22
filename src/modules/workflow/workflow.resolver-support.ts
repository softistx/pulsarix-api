import { requirePermission } from "../../core/access";
import type { Context } from "../../http/context";
import { type Permission, WorkflowService } from "./workflow.service";

// The service of the request's organisation, once the guard let the viewer in.
export async function scoped(ctx: Context, permission: Permission) {
  const { mongo, tenant } = await requirePermission(ctx, permission);
  return new WorkflowService(mongo, async (accountId) => {
    const organisationId = tenant._id.toHexString();
    return (await ctx.services.roleOf(organisationId, accountId)) !== null;
  });
}
