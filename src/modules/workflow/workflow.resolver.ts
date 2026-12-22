import type { Resolvers } from "@/generated/graphql/resolvers";
import { actionView } from "../automations/public";
import { dataLoaders } from "../data-loaders";
import { typeOf } from "../issues/public";
import { offered } from "./workflow.blocked";
import { scoped } from "./workflow.resolver-support";
import { applicable } from "./workflow.rules";

export const workflowResolvers: Resolvers = {
  Query: {
    workflowRuns: async (_, { projectId, first, after }, ctx) =>
      (await scoped(ctx, "project:read")).runs(projectId, first, after),
  },
  Mutation: {
    setWorkflow: async (_, { projectId, type, input }, ctx) =>
      (await scoped(ctx, "project:manage")).set(projectId, type ?? null, input),
    resetWorkflow: async (_, { projectId, type }, ctx) =>
      (await scoped(ctx, "project:manage")).reset(projectId, type ?? null),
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
      return offered(ctx, issue, workflow, statuses);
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
        // A transition stored before A37 has neither list.
        conditions: t.conditions ?? [],
        effects: (t.effects ?? []).map(actionView),
      })),
  },
  WorkflowRun: {
    id: (run) => run.id,
    transitionId: (run) => run.transitionId.toHexString(),
    projectId: (run) => run.projectId.toHexString(),
    issueId: (run) => run.issueId.toHexString(),
  },
};
