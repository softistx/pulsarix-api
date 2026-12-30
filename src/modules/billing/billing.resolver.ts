import type { Resolvers } from "@/generated/graphql/resolvers";
import { requireViewer } from "../../core/access";
import { invalid, required } from "../../core/shared/errors";
import { billing } from "./billing.resolver-support";

export const billingResolvers: Resolvers = {
  Query: {
    billingSettings: async (_, __, ctx) => {
      const { service, tenant } = await billing(ctx);
      return {
        currency: tenant.currency ?? null,
        defaultHourlyRate: await service.defaultHourlyRate(),
      };
    },
    projectBillingSettings: async (_, { projectId }, ctx) =>
      (await billing(ctx)).service.project(projectId),
  },
  Mutation: {
    updateBillingSettings: async (_, { input }, ctx) => {
      const { service, tenant, mongo } = await billing(ctx);
      const issues = required(input, ["currency"]);
      if (issues.length > 0) throw invalid(issues);
      // The currency goes first: a locked one changes nothing else.
      const organisation = input.currency
        ? await ctx.services.organisations.update(
            requireViewer(ctx).id,
            tenant,
            { currency: input.currency },
            mongo,
          )
        : tenant;
      if (input.defaultHourlyRate !== undefined) {
        await service.setDefaultHourlyRate(input.defaultHourlyRate);
      }
      return {
        currency: organisation.currency ?? null,
        defaultHourlyRate: await service.defaultHourlyRate(),
      };
    },
    updateProjectBillingSettings: async (_, { projectId, input }, ctx) =>
      (await billing(ctx)).service.updateProject(projectId, input),
  },
};
