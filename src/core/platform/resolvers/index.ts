import type { Resolvers } from "@/generated/graphql/resolvers";
import { operatorsResolvers } from "./operators.resolver";
import { platformOrganisationsResolvers } from "./organisations.resolver";

export const platformResolvers: Resolvers = {
  Query: {
    ...operatorsResolvers.Query,
    ...platformOrganisationsResolvers.Query,
  },
  Mutation: {
    ...operatorsResolvers.Mutation,
    ...platformOrganisationsResolvers.Mutation,
  },
  Operator: operatorsResolvers.Operator,
  PlatformLogEntry: operatorsResolvers.PlatformLogEntry,
  PlatformLogTarget: operatorsResolvers.PlatformLogTarget,
  PlatformOrganisation: platformOrganisationsResolvers.PlatformOrganisation,
};
