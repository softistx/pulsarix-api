import type { Resolvers } from "@/generated/graphql/resolvers";
import { intakeResolvers as requestResolvers } from "./intake.resolver";
import { publicLinkResolvers } from "./public-link.resolver";

// The module's one resolver map: the schema takes one per module.
export const intakeResolvers: Resolvers = {
  ...requestResolvers,
  ...publicLinkResolvers,
  Mutation: {
    ...requestResolvers.Mutation,
    ...publicLinkResolvers.Mutation,
  },
};
