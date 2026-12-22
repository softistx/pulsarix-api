import type { Resolvers } from "@/generated/graphql/resolvers";
import { dataLoaders } from "../data-loaders";
import { typeOf } from "../issues/public";
import { manager } from "./workflow.resolver-support";
import { applicable, verdict } from "./workflow.rules";

export const workflowResolvers: Resolvers = {
  Query: {
    workflowRuns: () => ({ nodes: [], endCursor: null, hasNextPage: false }),
  },
  Mutation: {
    setWorkflow: async (_, { projectId, type, input }, ctx) =>
      (await manager(ctx)).set(projectId, type ?? null, input),
    resetWorkflow: async (_, { projectId, type }, ctx) =>
      (await manager(ctx)).reset(projectId, type ?? null),
  },
  Project: {
    workflows: (project, _, ctx) =>
      dataLoaders(ctx).workflow.byProject.load(project.id),
  },
  Issue: {
    transitions: async (issue, _, ctx) => {
      const projectId = issue.projectId.toHexString();
      const loaders = dataLoaders(ctx);
      const [statuses, workflows] = await Promise.all([
        loaders.projects.statuses.load(projectId),
        loaders.workflow.byProject.load(projectId),
      ]);
      const workflow = applicable(workflows, typeOf(issue));
      const from = issue.statusId.toHexString();
      return statuses
        .filter(
          (status) =>
            status.id !== from &&
            verdict(workflow, from, status.id) === "allowed",
        )
        .map((status) => ({ status, blockedBy: [] }));
    },
  },
  Workflow: {
    id: (workflow) => workflow.id,
    projectId: (workflow) => workflow.projectId.toHexString(),
    type: (workflow) => workflow.type ?? null,
    statusIds: async (workflow, _, ctx) => {
      if (workflow.type) {
        return workflow.statusIds.map((id) => id.toHexString());
      }
      const statuses = await dataLoaders(ctx).projects.statuses.load(
        workflow.projectId.toHexString(),
      );
      return statuses.map((status) => status.id);
    },
    transitions: (workflow) =>
      workflow.transitions.map((t) => ({
        id: t.id.toHexString(),
        from: t.from?.toHexString() ?? null,
        to: t.to.toHexString(),
        conditions: [],
        effects: [],
      })),
  },
};
