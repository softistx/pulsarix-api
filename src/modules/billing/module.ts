import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import { billingSettings, billings, projectBilling } from "./billing.model";
import { billingResolvers } from "./billing.resolver";
import billingsTypeDefs from "./graphql/billings.graphqls" with {
  type: "text",
};
import settingsTypeDefs from "./graphql/settings.graphqls" with {
  type: "text",
};

// What tracked time is worth and what was billed of it: owners and admins only.
export const billingModule = defineModule({
  name: "billing",
  dependsOn: ["access", "organisations", "projects", "issues"],
  collections: { billingSettings, projectBilling, billings },
  typeDefs: [settingsTypeDefs, billingsTypeDefs],
  resolvers: billingResolvers as never,
  permissions: ["billing:manage"],
  defaultGrants: {
    admin: ["billing:manage"],
  },
  codes: defineCodes("billing", [
    "disabled",
    "unknown-member",
    "not-found",
    "changed",
    "nothing-to-bill",
    "unpriced",
    "too-large",
    "already-released",
  ]),
});
