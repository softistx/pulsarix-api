import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../data-loaders";
import { scoped } from "./links.resolver-support";

export const linksResolvers: Resolvers = {
  Mutation: {
    addIssueLink: async (_, { issueId, input }, ctx) =>
      (await scoped(ctx)).add(issueId, input),
    removeIssueLink: async (_, { id }, ctx) => (await scoped(ctx)).remove(id),
  },
  Issue: {
    links: (issue, _, ctx) => dataLoaders(ctx).links.links.load(issue.id),
    blocked: (issue, _, ctx) => dataLoaders(ctx).links.blocked.load(issue.id),
  },
};
