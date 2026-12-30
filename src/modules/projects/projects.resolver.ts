import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../data-loaders";
import { publicStateOfStatus } from "./projects.model";
import { manager, reader } from "./projects.resolver-support";

export const projectsResolvers: Resolvers = {
  Query: {
    projects: async (_, { includeArchived }, ctx) =>
      (await reader(ctx)).projects.list(includeArchived ?? false),
    project: async (_, { key }, ctx) => (await reader(ctx)).projects.byKey(key),
  },
  Mutation: {
    createProject: async (_, { input }, ctx) =>
      (await manager(ctx)).projects.create(input),
    updateProject: async (_, { id, input }, ctx) =>
      (await manager(ctx)).projects.update(id, input),
    archiveProject: async (_, { id }, ctx) =>
      (await manager(ctx)).projects.setArchived(id, true),
    unarchiveProject: async (_, { id }, ctx) =>
      (await manager(ctx)).projects.setArchived(id, false),
    createStatus: async (_, { input }, ctx) =>
      (await manager(ctx)).statuses.create(input),
    updateStatus: async (_, { id, input, projectId }, ctx) =>
      (await manager(ctx)).statuses.update(id, input, projectId),
    reorderStatuses: async (_, { projectId, ids }, ctx) =>
      (await manager(ctx)).statuses.reorder(projectId, ids),
    deleteStatus: async (_, { id, projectId }, ctx) =>
      (await manager(ctx)).statuses.delete(id, projectId),
    createLabel: async (_, { input }, ctx) =>
      (await manager(ctx)).labels.create(input),
    updateLabel: async (_, { id, input, projectId }, ctx) =>
      (await manager(ctx)).labels.update(id, input, projectId),
    deleteLabel: async (_, { id, projectId }, ctx) =>
      (await manager(ctx)).labels.delete(id, projectId),
    setIssueTemplate: async (_, { projectId, type, input }, ctx) =>
      (await manager(ctx)).templates.set(projectId, type, input),
    clearIssueTemplate: async (_, { projectId, type }, ctx) =>
      (await manager(ctx)).templates.clear(projectId, type),
  },
  Project: {
    id: (project) => project.id,
    previousKeys: (project) => project.previousKeys ?? [],
    icon: (project) => project.icon ?? null,
    sprintsEnabled: (project) => project.sprintsEnabled === true,
    sprintLengthWeeks: (project) => project.sprintLengthWeeks ?? 2,
    statuses: (project, _, ctx) =>
      dataLoaders(ctx).projects.statuses.load(project.id),
    labels: (project, _, ctx) =>
      dataLoaders(ctx).projects.labels.load(project.id),
    templates: (project, _, ctx) =>
      dataLoaders(ctx).projects.templates.load(project.id),
  },
  IssueTemplate: {
    id: (template) => template.id,
    projectId: (template) => template.projectId.toHexString(),
    labelIds: (template) => template.labelIds.map((id) => id.toHexString()),
  },
  Status: {
    id: (status) => status.id,
    projectId: (status) => status.projectId.toHexString(),
    publicState: (status) => publicStateOfStatus(status),
  },
  Label: {
    billable: (label) => label.billable ?? null,
    id: (label) => label.id,
    projectId: (label) => label.projectId.toHexString(),
  },
};
