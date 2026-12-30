import { requirePermission, requireViewer } from "../../core/access";
import type { Context } from "../../http/context";
import { localeOfRequest } from "../../i18n/locale";
import { say } from "../../i18n/say";
import { billingDisabled } from "./billing.errors";
import { BillingsService, PreparationService } from "./services";
import { BillingService } from "./services/settings.service";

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
  // An organisation that bills has a currency (checked when it turns it on).
  const preparation = new PreparationService(mongo, tenant.currency ?? "");
  const billings = new BillingsService(
    mongo,
    preparation,
    requireViewer(ctx).id,
  );
  return { service, preparation, billings, tenant, mongo };
}

// The statement's column names, in the request's language.
export function csvWord() {
  const locale = localeOfRequest();
  return (key: string) => say(`billing.csv.${key}`, locale);
}
