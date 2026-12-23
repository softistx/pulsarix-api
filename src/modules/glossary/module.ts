import { defineModule } from "@softistx/alxia-modules";
import { defineCodes } from "../../i18n/define-codes";
import glossaryTypeDefs from "./glossary.graphqls" with { type: "text" };
import { glossaryLocks, glossaryTerms } from "./glossary.model";
import { glossaryResolvers } from "./glossary.resolver";

// The organisation's translation glossary: read by every member, written by
// those who administer the organisation.
export const glossaryModule = defineModule({
  name: "glossary",
  dependsOn: ["access", "organisations", "languages"],
  collections: { glossaryTerms, glossaryLocks },
  typeDefs: [glossaryTypeDefs],
  resolvers: glossaryResolvers as never,
  codes: defineCodes("glossary", [
    "not-found",
    "duplicate",
    "too-many",
    "stale-version",
  ]),
});
