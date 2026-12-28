import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import platformTypeDefs from "./platform.graphqls" with { type: "text" };
import { platformResolvers } from "./resolvers";

// The operators' console: its operators, their invitations, the append-only
// platform log and the suspension of organisations. The operators, invitations
// and log collections are `@softistx/alxia-operators`', which creates them
// itself; it grants nothing inside an organisation.
export const platformModule = defineModule({
  name: "platform",
  dependsOn: ["access", "organisations"],
  typeDefs: [platformTypeDefs],
  resolvers: platformResolvers,
  codes: defineCodes("platform", [
    "not-found",
    "forbidden",
    "already-operator",
    "last-owner",
    "account-not-found",
    "account-disabled",
    "email-invalid",
    "role-invalid",
    "email-not-verified",
    "email-mismatch",
    "invitation-invalid",
    "invitation-not-pending",
    "invite-too-soon",
    "pending-invitations-limit",
    "accounts-timeout",
  ]),
});
