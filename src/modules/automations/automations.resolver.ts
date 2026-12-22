import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../data-loaders";
import { automations } from "./automations.resolver-support";

export const automationsResolvers: Resolvers = {
  Query: {
    automationRuns: async (_, { ruleId, projectId, first, after }, ctx) =>
      (await automations(ctx, "project:read")).runs(
        ruleId,
        projectId,
        first,
        after,
      ),
  },
  Mutation: {
    createAutomationRule: async (_, { input }, ctx) =>
      (await automations(ctx, "project:manage")).create(input),
    updateAutomationRule: async (_, { id, input, projectId }, ctx) =>
      (await automations(ctx, "project:manage")).update(id, input, projectId),
    deleteAutomationRule: async (_, { id, projectId }, ctx) =>
      (await automations(ctx, "project:manage")).delete(id, projectId),
  },
  Project: {
    automationRules: (project, _, ctx) =>
      dataLoaders(ctx).automations.byProject.load(project.id),
  },
  AutomationRule: {
    id: (rule) => rule.id,
    lastRun: (rule, _, ctx) =>
      dataLoaders(ctx).automations.lastRun.load(rule.id),
    projectId: (rule) => rule.projectId.toHexString(),
    conditions: (rule) =>
      rule.conditions.map(({ kind, operator, values }) => ({
        kind,
        operator,
        types: kind === "type" ? (values as never) : null,
        priorities: kind === "priority" ? (values as never) : null,
        labelIds: kind === "label" ? values : null,
      })),
    actions: (rule) =>
      rule.actions.map((action) => ({
        ...action,
        customValue:
          action.custom && action.customKind
            ? {
                fieldId: action.custom.fieldId,
                kind: action.customKind,
                text: action.custom.value?.text ?? null,
                number: action.custom.value?.number ?? null,
                date: action.custom.value?.date ?? null,
                optionIds: action.custom.value?.optionIds ?? null,
                personId: action.custom.value?.personId ?? null,
              }
            : null,
      })),
  },
  AutomationRun: {
    id: (run) => run.id,
    ruleId: (run) => run.ruleId.toHexString(),
    projectId: (run) => run.projectId.toHexString(),
    issueId: (run) => run.issueId.toHexString(),
  },
};
