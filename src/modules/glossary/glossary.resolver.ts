import type { Resolvers } from "@/generated/graphql/resolvers";
import { manager, reader } from "./glossary.resolver-support";

export const glossaryResolvers: Resolvers = {
  Query: {
    glossaryTerms: async (_, __, ctx) => (await reader(ctx)).list(),
  },
  Mutation: {
    createGlossaryTerm: async (_, { input }, ctx) =>
      (await manager(ctx)).create(input),
    updateGlossaryTerm: async (_, { id, input }, ctx) =>
      (await manager(ctx)).update(id, input),
    deleteGlossaryTerm: async (_, { id }, ctx) =>
      (await manager(ctx)).delete(id),
    alwaysTranslate: async (_, { input }, ctx) =>
      (await manager(ctx)).alwaysTranslate(input),
  },
};
