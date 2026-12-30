import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../data-loaders";
import { scoped } from "./comments.resolver-support";
import { isClientEntry } from "./comments.sources";

export const commentsResolvers: Resolvers = {
  Query: {
    comments: async (_, { issueId, first, after }, ctx) =>
      (await scoped(ctx, "comment:read")).list(issueId, first, after),
  },
  Mutation: {
    addComment: async (_, { issueId, input, projectId }, ctx) =>
      (await scoped(ctx, "comment:write")).add(issueId, input, projectId),
    editComment: async (_, { id, input, projectId }, ctx) =>
      (await scoped(ctx, "comment:write")).edit(id, input, projectId),
    // Reading is enough: the service lets through the author (who may have been
    // made a viewer since) and an admin or an owner, no one else.
    deleteComment: async (_, { id, projectId }, ctx) =>
      (await scoped(ctx, "comment:read")).delete(id, projectId),
  },
  Issue: {
    commentCount: (issue, _, ctx) =>
      dataLoaders(ctx).comments.count.load(issue.id),
  },
  Comment: {
    id: (comment) => comment.id,
    format: (comment) =>
      isClientEntry(comment) ? "plain" : (comment.format ?? "plain"),
    issueId: (comment) => comment.issueId.toHexString(),
    source: (comment) => (isClientEntry(comment) ? "CLIENT" : "TEAM"),
    reportId: (comment) => (isClientEntry(comment) ? comment.reportId : null),
    reporterName: (comment) =>
      isClientEntry(comment) ? comment.reporterName : null,
  },
};
