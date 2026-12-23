import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import formsTypeDefs from "./forms.graphqls" with { type: "text" };
import { formsResolvers } from "./forms.resolver";
import { forms, formVersions } from "./models";

// The request forms a project shows its reporters. It owns no permission:
// reading follows `project:read`, writing `project:manage`.
export const formsModule = defineModule({
  name: "forms",
  dependsOn: ["access", "organisations", "projects", "fields", "languages"],
  collections: { forms, formVersions },
  typeDefs: [formsTypeDefs],
  resolvers: formsResolvers as never,
  codes: defineCodes("forms", [
    "not-found",
    "name-taken",
    "too-many",
    "stale-version",
    "in-use",
    "not-published",
    "project-archived",
    "duplicate",
    "title-field",
    "not-limitable",
    "host-key-required",
    "type-field-required",
  ]),
});
