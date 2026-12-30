import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import billingTypeDefs from "./billing.graphqls" with { type: "text" };
import { billingSettings, projectBilling } from "./billing.model";
import { billingResolvers } from "./billing.resolver";

// What tracked time is worth: the rates, read and set by owners and admins.
export const billingModule = defineModule({
  name: "billing",
  dependsOn: ["access", "organisations", "projects"],
  collections: { billingSettings, projectBilling },
  typeDefs: [billingTypeDefs],
  resolvers: billingResolvers as never,
  permissions: ["billing:manage"],
  defaultGrants: {
    admin: ["billing:manage"],
  },
  codes: defineCodes("billing", ["disabled", "unknown-member"]),
});
