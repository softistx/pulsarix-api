import { defineModule } from "@softistx/alxia-modules";
import { languagesCodes } from "./languages.errors";
import typeDefs from "./languages.graphqls" with { type: "text" };
import { languages } from "./languages.model";
import { languagesResolvers } from "./languages.resolver";

// The languages shipped: global, in the core database.
export const languagesModule = defineModule({
  name: "languages",
  coreCollections: { languages },
  typeDefs: [typeDefs],
  resolvers: languagesResolvers,
  codes: languagesCodes,
});
