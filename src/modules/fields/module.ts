import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import fieldsTypeDefs from "./fields.graphqls" with { type: "text" };
import { customFields } from "./fields.model";
import { fieldsResolvers } from "./fields.resolver";

// The custom fields a project adds to its issues. It owns no permission:
// reading follows `project:read`, writing `project:manage`.
export const fieldsModule = defineModule({
  name: "fields",
  dependsOn: ["access", "organisations", "projects"],
  collections: { customFields },
  typeDefs: [fieldsTypeDefs],
  resolvers: fieldsResolvers as never,
  codes: defineCodes("fields", [
    "not-found",
    "name-taken",
    "too-many",
    "option-not-found",
    "archived",
    "value-invalid",
    "type-not-allowed",
    "person-not-member",
  ]),
});
