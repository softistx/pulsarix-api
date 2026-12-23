import type { Resolvers } from "@/generated/graphql/resolvers";
import { scoped } from "./notifications.resolver-support";

export const notificationsResolvers: Resolvers = {
  Query: {
    notices: async (_, { first, after, unread }, ctx) =>
      (await scoped(ctx)).list({ first, after, unread }),
    notificationPreferences: async (_, __, ctx) =>
      (await scoped(ctx)).preferences(),
  },
  Mutation: {
    markNoticesRead: async (_, { ids }, ctx) =>
      (await scoped(ctx)).markRead(ids),
    markNoticesSeen: async (_, { upTo }, ctx) =>
      (await scoped(ctx)).markSeen(upTo),
    updateNotificationPreferences: async (_, input, ctx) =>
      (await scoped(ctx)).updatePreferences(input),
  },
};
