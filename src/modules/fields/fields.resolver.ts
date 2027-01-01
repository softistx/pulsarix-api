import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../data-loaders";
import type { GlobalFieldChangedFor } from "./fields.port";
import {
  choosers,
  globals,
  makers,
  manager,
  uses,
} from "./fields.resolver-support";
import { listed } from "./fields.rules";
import { shownOptions } from "./fields.utils";

export const fieldsResolvers = (changed: GlobalFieldChangedFor): Resolvers => ({
  Query: {
    globalCustomFields: async (_, { includeArchived }, ctx) =>
      listed(
        await (await choosers(ctx, changed)).list(),
        includeArchived ?? false,
      ),
  },
  Mutation: {
    createGlobalCustomField: async (_, { input }, ctx) =>
      (await globals(ctx, changed)).create(input),
    updateGlobalCustomField: async (_, { id, input }, ctx) =>
      (await globals(ctx, changed)).update(id, input),
    archiveGlobalCustomField: async (_, { id }, ctx) =>
      (await globals(ctx, changed)).setArchived(id, true),
    unarchiveGlobalCustomField: async (_, { id }, ctx) =>
      (await globals(ctx, changed)).setArchived(id, false),
    useGlobalCustomField: async (_, { fieldId, projectId, types }, ctx) =>
      (await uses(ctx)).use(fieldId, projectId, types ?? []),
    setGlobalCustomFieldTypes: async (_, { fieldId, projectId, types }, ctx) =>
      (await uses(ctx)).setTypes(fieldId, projectId, types),
    stopUsingGlobalCustomField: async (_, { fieldId, projectId }, ctx) =>
      (await uses(ctx)).stop(fieldId, projectId),
    makeCustomFieldGlobal: async (_, { id, projectId }, ctx) =>
      (await makers(ctx)).makeGlobal(id, projectId),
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
    options: (field) => shownOptions(field.options),
  },
  GlobalCustomField: {
    id: (field) => field.id,
    options: (field) => shownOptions(field.options),
    labels: (field) => field.labels ?? [],
    helps: (field) => field.helps ?? [],
    projects: (field, _, ctx) =>
      dataLoaders(ctx).fields.usingProjects.load(field.id),
  },
});
