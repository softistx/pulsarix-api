import type { withProject } from "~/issues";
import { tenancy } from "../src/config/db";
import {
  type EngineDeps,
  runAutomations,
} from "../src/modules/automations/automations.engine";
import {
  type AutomationJob,
  useAutomationQueue,
} from "../src/modules/automations/automations.matcher";
import { authApp } from "./auth";

export const CreateRule = `mutation($input: CreateAutomationRuleInput!) {
  createAutomationRule(input: $input) { id trigger { kind } lastRun { id } }
}`;
export const UpdateRule = `mutation($id: ID!, $input: UpdateAutomationRuleInput!, $projectId: ID!) {
  updateAutomationRule(id: $id, input: $input, projectId: $projectId) { id }
}`;
export const LastRuns = `query($key: String!) { project(key: $key) {
  automationRules { id lastRun { issueKey outcome } }
} }`;
const Comments = `query($issueId: ID!) { comments(issueId: $issueId) { nodes { body } } }`;

export const engineDeps: EngineDeps = {
  suspended: async () => false,
  mongo: (organisationId) => tenancy.databaseOf(organisationId),
  timeZone: async () => "UTC",
  isMember: async (organisationId, accountId) =>
    (await authApp().auth.membership.roleOf(organisationId, accountId)) !==
    null,
};

// Holds the jobs the API enqueues; `drain` runs them as the worker would.
export function stubQueue() {
  const jobs: AutomationJob[] = [];
  const restore = useAutomationQueue({
    add: async (job) => {
      jobs.push(job);
    },
    get: async () => undefined,
    retry: async () => {},
  });
  const drain = async () => {
    for (const job of jobs.splice(0)) await runAutomations(engineDeps, job);
  };
  return { jobs, drain, restore };
}

// The rule and comment calls on a project made by `withProject`.
export function automationsOn(t: Awaited<ReturnType<typeof withProject>>) {
  // A rule that comments `body` on the issue its trigger happens to.
  const rule = async (trigger: object, body: string) =>
    (
      await t.asOwner.call<{ createAutomationRule: { id: string } }>(
        CreateRule,
        {
          input: {
            projectId: t.project.id,
            name: body,
            trigger,
            actions: [{ comment: { body } }],
          },
        },
      )
    ).createAutomationRule.id;
  const comments = async (issueId: string) =>
    (
      await t.asOwner.call<{ comments: { nodes: { body: string }[] } }>(
        Comments,
        { issueId },
      )
    ).comments.nodes.map((c) => c.body);
  return { rule, comments };
}
