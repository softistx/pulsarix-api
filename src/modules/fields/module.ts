import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import fieldsTypeDefs from "./fields.graphqls" with { type: "text" };
import { customFields, customFieldUses, fieldLocks } from "./fields.model";
import type { GlobalFieldChangedFor } from "./fields.port";
import { fieldsResolvers } from "./fields.resolver";

// The custom fields a project adds to its issues, and the organisation's global
// ones that projects use. It owns no permission: reading follows
// `project:read`, writing a project's fields and uses `project:manage`, and a
// global field `organisation:manage`. `changed` is who keeps copies of the
// global fields, never defaulted.
export const fieldsModule = (changed: GlobalFieldChangedFor) =>
  defineModule({
    name: "fields",
    dependsOn: ["access", "organisations", "projects", "languages"],
    collections: { customFields, customFieldUses, fieldLocks },
    typeDefs: [fieldsTypeDefs],
    resolvers: fieldsResolvers(changed) as never,
    codes: defineCodes("fields", [
      "not-found",
      "name-taken",
      "too-many",
      "option-not-found",
      "archived",
      "value-invalid",
      "type-not-allowed",
      "person-not-member",
      "global",
    ]),
  });
