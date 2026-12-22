import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../data-loaders";
import { manager } from "./fields.resolver-support";
import { listed } from "./fields.rules";

export const fieldsResolvers: Resolvers = {
  Mutation: {
    createCustomField: async (_, { input }, ctx) =>
      (await manager(ctx)).create(input),
    updateCustomField: async (_, { id, input, projectId }, ctx) =>
      (await manager(ctx)).update(id, input, projectId),
    reorderCustomFields: async (_, { projectId, ids }, ctx) =>
      (await manager(ctx)).reorder(projectId, ids),
    archiveCustomField: async (_, { id, projectId }, ctx) =>
      (await manager(ctx)).setArchived(id, projectId, true),
    unarchiveCustomField: async (_, { id, projectId }, ctx) =>
      (await manager(ctx)).setArchived(id, projectId, false),
  },
  Project: {
    fields: async (project, { includeArchived }, ctx) =>
      listed(
        await dataLoaders(ctx).fields.byProject.load(project.id),
        includeArchived ?? false,
      ),
  },
  CustomField: {
    id: (field) => field.id,
    projectId: (field) => field.projectId.toHexString(),
    options: (field) =>
      field.options.map((option) => ({
        id: option.id.toHexString(),
        label: option.label,
        colour: option.colour,
      })),
  },
};
