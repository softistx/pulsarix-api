import { requirePermission } from "../../core/access";
import type { Context } from "../../http/context";
import { billingDisabled } from "./billing.errors";
import { BillingService } from "./billing.service";

// The guard of every billing operation: owners and admins, on an organisation
// that bills. The rates are read through nothing else.
export async function billing(ctx: Context) {
  const { mongo, tenant } = await requirePermission(ctx, "billing:manage");
  if (!tenant.billing) throw billingDisabled();
  const organisationId = tenant._id.toHexString();
  const service = new BillingService(
    mongo,
    async (accountId) =>
      (await ctx.services.roleOf(organisationId, accountId)) !== null,
  );
  return { service, tenant, mongo };
}
