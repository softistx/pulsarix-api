import type { Resolvers } from "@/generated/graphql/resolvers";
import {
  scoped,
  subscriptionOf,
  throttlePushSubscribe,
} from "./notifications.resolver-support";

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
    subscribePush: async (_, { input }, ctx) => {
      const service = await scoped(ctx);
      await throttlePushSubscribe(ctx);
      return service.subscribePush(subscriptionOf(input));
    },
    unsubscribePush: async (_, { endpoint }, ctx) =>
      (await scoped(ctx, { removal: true })).unsubscribePush(endpoint),
  },
};
