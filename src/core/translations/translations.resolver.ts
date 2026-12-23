import type { Resolvers } from "@/generated/graphql/resolvers";
import { textCatalogue } from "./translations.rules";

// Public, as `languages` is: the sign-in page needs its words. Served from
// memory.
export const translationsResolvers: Resolvers = {
  Query: {
    textCatalogue: (_: unknown, args) =>
      textCatalogue(args.scope, args.language),
  },
};
