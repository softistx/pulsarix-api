import { defineModule } from "@softistx/alxia-modules";
import typeDefs from "./translations.graphqls" with { type: "text" };
import { translations } from "./translations.model";
import { translationsResolvers } from "./translations.resolver";

// The texts laid over the code's: global, in the core database. Written by the
// operator's scripts only.
export const translationsModule = defineModule({
  name: "translations",
  dependsOn: ["languages"],
  coreCollections: { translations },
  typeDefs: [typeDefs],
  resolvers: translationsResolvers,
});
