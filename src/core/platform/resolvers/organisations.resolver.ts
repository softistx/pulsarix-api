import { actorOf } from "@softistx/alxia-operators";
import type { Resolvers } from "@/generated/graphql/resolvers";
import { answered, requireOperator } from "../platform.resolver-support";

export const platformOrganisationsResolvers = {
  Query: {
    platformOrganisations: async (_, { filter, first, after }, ctx) => {
      await requireOperator(ctx, "view");
      const page = await answered(() =>
        ctx.operators.organisations.list({ ...filter, first, after }),
      );
      return {
        nodes: page.items,
        totalCount: page.totalCount,
        pageInfo: {
          startCursor: after ?? null,
          endCursor: page.nextCursor,
          hasNextPage: page.nextCursor !== null,
          hasPreviousPage: after !== null && after !== undefined,
        },
      };
    },
    platformOrganisation: async (_, { id }, ctx) => {
      await requireOperator(ctx, "view");
      return ctx.operators.organisations.get(id);
    },
  },
  Mutation: {
    suspendOrganisation: async (_, { id, reason }, ctx) => {
      const { key } = await requireOperator(ctx, "tenants");
      return ctx.operators.organisations.suspend(actorOf(key), id, reason);
    },
    restoreOrganisation: async (_, { id }, ctx) => {
      const { key } = await requireOperator(ctx, "tenants");
      return ctx.operators.organisations.restore(actorOf(key), id);
    },
  },
  PlatformOrganisation: {
    id: (organisation) => organisation.id,
    suspendedAt: (organisation) => organisation.suspendedAt ?? null,
    suspensionReason: (organisation) => organisation.suspensionReason ?? null,
    memberCount: (organisation, _, ctx) =>
      ctx.operators.organisations.memberCount(organisation.id),
  },
} satisfies Resolvers;
