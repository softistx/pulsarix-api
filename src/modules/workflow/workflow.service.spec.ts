import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { memberWith } from "~/auth";
import { stubQueue } from "~/automations";
import { codeOf } from "~/http";
import { Create, DeleteStatus, kit, Move, Update, withProject } from "~/issues";
import { CreateStatus } from "~/projects";

const shown = `id type version statusIds transitions { id from to }`;
const SetFlow = `mutation($projectId: ID!, $type: IssueType, $input: WorkflowInput!) {
  setWorkflow(projectId: $projectId, type: $type, input: $input) { ${shown} }
}`;
const Reset = `mutation($projectId: ID!, $type: IssueType) {
  resetWorkflow(projectId: $projectId, type: $type)
}`;
const Read = `query($key: String!) { project(key: $key) { workflows { ${shown} } } }`;
const Offered = `query($key: String!) { issue(key: $key) { transitions { status { id } } } }`;
const Bulk = `mutation($ids: [ID!]!, $input: BulkUpdateIssueInput!, $projectId: ID!) {
  updateIssues(ids: $ids, input: $input, projectId: $projectId) {
    updated { id } failures { id code }
  }
}`;
const Runs = `query($ruleId: ID!, $projectId: ID!) {
  automationRuns(ruleId: $ruleId, projectId: $projectId) {
    nodes { outcome error }
  }
}`;
const ReadIssue = `query($key: String!) { issue(key: $key) { statusId priority } }`;

interface Workflow {
  id: string;
  type: string | null;
  version: number;
  statusIds: string[];
  transitions: { id: string; from: string | null; to: string }[];
}

async function setup() {
  const t = await withProject();
  const projectId = t.project.id;
  const set = async (input: object, type: string | null = null) =>
    (
      await t.asOwner.call<{ setWorkflow: Workflow }>(SetFlow, {
        projectId,
        type,
        input,
      })
    ).setWorkflow;
  const attempt = (input: object, type: string | null = null) =>
    t.asOwner.attempt(SetFlow, { projectId, type, input });
  const workflows = async () =>
    (
      await t.asOwner.call<{ project: { workflows: Workflow[] } }>(Read, {
        key: t.project.key,
      })
    ).project.workflows;
  const move = (id: string, statusId: string) =>
    t.asOwner.attempt(Move, { id, statusId, projectId });
  const offered = async (key: string) =>
    (
      await t.asOwner.call<{
        issue: { transitions: { status: { id: string } }[] };
      }>(Offered, { key })
    ).issue.transitions.map((move) => move.status.id);
  const read = async (key: string) =>
    (
      await t.asOwner.call<{ issue: { statusId: string; priority: string } }>(
        ReadIssue,
        { key },
      )
    ).issue;
  const every = t.project.statuses.map((status) => status.id);
  return {
    ...t,
    every,
    projectId,
    set,
    attempt,
    workflows,
    move,
    offered,
    read,
  };
}

// backlog -> todo -> inProgress, and anything may be cancelled into done.
const steps = (t: Awaited<ReturnType<typeof setup>>) => ({
  transitions: [
    { from: t.backlog, to: t.todo },
    { from: t.todo, to: t.inProgress },
    { from: null, to: t.done },
  ],
});

describe("with no workflow", () => {
  test("any move is allowed and every other status is offered", async () => {
    const t = await setup();
    const issue = await t.make("A");
    expect(await t.offered(issue.key)).toEqual(
      t.every.filter((id) => id !== t.backlog),
    );
    expect((await t.move(issue.id, t.done)).errors).toBeUndefined();
    expect((await t.move(issue.id, t.triage)).errors).toBeUndefined();
    expect(await t.workflows()).toEqual([]);
  });
});

describe("the project's workflow", () => {
  test("refuses a move without a transition, naming both statuses", async () => {
    const t = await setup();
    const issue = await t.make("A");
    await t.set(steps(t));
    const refused = await t.move(issue.id, t.inProgress);
    expect(codeOf(refused)).toBe("workflow.errors.transition-not-allowed");
    expect(refused.errors?.[0]?.extensions?.params).toMatchObject({
      from: t.project.statuses[1]?.name,
      to: t.project.statuses[3]?.name,
    });
    expect((await t.read(issue.key)).statusId).toBe(t.backlog);
    expect(await t.offered(issue.key)).toEqual([t.todo, t.done]);
    // Reordering in the same column is not a transition.
    expect((await t.move(issue.id, t.backlog)).errors).toBeUndefined();
    expect((await t.move(issue.id, t.todo)).errors).toBeUndefined();
  });

  test("covers every status, and allows any move without transitions", async () => {
    const t = await setup();
    const made = await t.set({});
    expect(made).toMatchObject({
      type: null,
      statusIds: t.every,
      transitions: [],
    });
    const issue = await t.make("A");
    expect((await t.move(issue.id, t.done)).errors).toBeUndefined();
  });

  test("a bulk update reports the refused issue and changes nothing on it", async () => {
    const t = await setup();
    const stuck = await t.make("A");
    const free = await t.make("B", { statusId: t.todo });
    await t.set(steps(t));
    const { updateIssues } = await t.asOwner.call<{
      updateIssues: {
        updated: { id: string }[];
        failures: { id: string; code: string }[];
      };
    }>(Bulk, {
      ids: [stuck.id, free.id],
      input: { statusId: t.inProgress, priority: "urgent" },
      projectId: t.projectId,
    });
    expect(updateIssues).toEqual({
      updated: [{ id: free.id }],
      failures: [
        { id: stuck.id, code: "workflow.errors.transition-not-allowed" },
      ],
    });
    const left = await t.read(stuck.key);
    expect(left.statusId).toBe(t.backlog);
    expect(left.priority).not.toBe("urgent");
  });
});

describe("a type's workflow", () => {
  test("overrides the project's for its type only", async () => {
    const t = await setup();
    await t.set(steps(t));
    await t.set({ statusIds: [t.backlog, t.inProgress] }, "bug");
    const bug = await t.make("A bug", { type: "bug" });
    const task = await t.make("A task");
    expect(await t.offered(bug.key)).toEqual([t.inProgress]);
    expect(codeOf(await t.move(bug.id, t.todo))).toBe(
      "workflow.errors.status-not-in-workflow",
    );
    expect((await t.move(bug.id, t.inProgress)).errors).toBeUndefined();
    expect(codeOf(await t.move(task.id, t.inProgress))).toBe(
      "workflow.errors.transition-not-allowed",
    );
  });

  test("lets an issue leave a status it does not have", async () => {
    const t = await setup();
    const issue = await t.make("A", { type: "bug", statusId: t.done });
    await t.set(
      {
        statusIds: [t.backlog, t.todo],
        transitions: [{ from: t.backlog, to: t.todo }],
      },
      "bug",
    );
    expect(await t.offered(issue.key)).toEqual([t.backlog, t.todo]);
    expect((await t.move(issue.id, t.todo)).errors).toBeUndefined();
    expect(codeOf(await t.move(issue.id, t.backlog))).toBe(
      "workflow.errors.transition-not-allowed",
    );
  });

  test("binds the chosen and the default status of a new issue", async () => {
    const t = await setup();
    await t.set({ statusIds: [t.todo, t.inProgress] }, "bug");
    expect((await t.make("A", { type: "bug" })).statusId).toBe(t.todo);
    const refused = await t.asOwner.attempt(Create, {
      input: {
        projectId: t.projectId,
        title: "B",
        type: "bug",
        statusId: t.done,
      },
    });
    expect(codeOf(refused)).toBe("workflow.errors.status-not-in-workflow");
  });

  test("is checked against the status, not when only the type changes", async () => {
    const t = await setup();
    const issue = await t.make("A", { statusId: t.done });
    await t.set({ statusIds: [t.backlog] }, "bug");
    const changed = await t.asOwner.attempt(Update, {
      id: issue.id,
      input: { type: "bug" },
      projectId: t.projectId,
    });
    expect(changed.errors).toBeUndefined();
    expect((await t.read(issue.key)).statusId).toBe(t.done);
  });
});

describe("setting a workflow", () => {
  test("names the field that does not hold", async () => {
    const t = await setup();
    const cases: [object, string | null][] = [
      [{ statusIds: [] }, "bug"],
      [{ statusIds: [t.todo] }, null],
      [{ transitions: [{ from: t.todo, to: t.todo }] }, null],
      [
        { statusIds: [t.todo], transitions: [{ from: null, to: t.done }] },
        "bug",
      ],
    ];
    for (const [input, type] of cases) {
      expect(codeOf(await t.attempt(input, type))).toBe(
        "workflow.errors.invalid",
      );
    }
    expect(await t.workflows()).toEqual([]);
  });

  test("keeps the ids of kept transitions and refuses a stale version", async () => {
    const t = await setup();
    const first = await t.set({
      transitions: [{ from: t.backlog, to: t.todo }],
    });
    const second = await t.set({
      version: first.version,
      transitions: [
        { from: t.backlog, to: t.todo },
        { from: null, to: t.done },
      ],
    });
    expect(second.version).toBeGreaterThan(first.version);
    expect(second.transitions[0]?.id).toBe(first.transitions[0]?.id as string);
    const stale = await t.attempt({ version: first.version });
    expect(codeOf(stale)).toBe("workflow.errors.stale-version");
    expect((await t.workflows())[0]?.transitions).toHaveLength(2);
  });

  test("is undone by a reset", async () => {
    const t = await setup();
    await t.set(steps(t));
    const reset = async () =>
      (
        await t.asOwner.call<{ resetWorkflow: boolean }>(Reset, {
          projectId: t.projectId,
        })
      ).resetWorkflow;
    expect(await reset()).toBe(true);
    expect(await reset()).toBe(false);
    expect(await t.workflows()).toEqual([]);
  });

  test("needs project:manage, which reading does not", async () => {
    const t = await setup();
    await t.set({});
    const member = await memberWith(
      kit,
      t.organisation.id,
      t.owner.token,
      "member",
    );
    const asMember = kit.client(member.token, {
      organisation: t.organisation.id,
    });
    const variables = { projectId: t.projectId, input: {} };
    expect(codeOf(await asMember.attempt(SetFlow, variables))).toBe(
      "auth.errors.forbidden",
    );
    expect(codeOf(await asMember.attempt(Reset, variables))).toBe(
      "auth.errors.forbidden",
    );
    const { project } = await asMember.call<{
      project: { workflows: Workflow[] };
    }>(Read, { key: t.project.key });
    expect(project.workflows).toHaveLength(1);
  });

  test("does not reach another organisation's project", async () => {
    const t = await setup();
    const other = await setup();
    const reached = await other.asOwner.attempt(SetFlow, {
      projectId: t.projectId,
      input: {},
    });
    expect(codeOf(reached)).toBe("projects.errors.not-found");
    expect(await t.workflows()).toEqual([]);
  });
});

describe("deleting a status", () => {
  test("drops its transitions, and a type workflow left empty", async () => {
    const t = await setup();
    const { createStatus } = await t.asOwner.call<{
      createStatus: { id: string };
    }>(CreateStatus, {
      input: {
        projectId: t.projectId,
        name: "Review",
        category: "inProgress",
        colour: "#336699",
      },
    });
    const review = createStatus.id;
    await t.set({
      transitions: [
        { from: t.todo, to: review },
        { from: review, to: t.done },
        { from: t.todo, to: t.done },
      ],
    });
    await t.set({ statusIds: [review] }, "bug");
    await t.set({ statusIds: [review, t.done] }, "story");
    await t.asOwner.call(DeleteStatus, { id: review, projectId: t.projectId });
    const left = await t.workflows();
    expect(left.map((w) => w.type)).toEqual([null, "story"]);
    expect(left[0]?.transitions).toMatchObject([{ from: t.todo, to: t.done }]);
    expect(left[1]?.statusIds).toEqual([t.done]);
  });
});

describe("an automation's move", () => {
  let queue: ReturnType<typeof stubQueue>;
  beforeEach(() => {
    queue = stubQueue();
  });
  afterEach(() => queue.restore());

  test("that the workflow refuses is logged as failed", async () => {
    const t = await setup();
    await t.set(steps(t));
    const { createAutomationRule } = await t.asOwner.call<{
      createAutomationRule: { id: string };
    }>(
      `mutation($input: CreateAutomationRuleInput!) {
        createAutomationRule(input: $input) { id }
      }`,
      {
        input: {
          projectId: t.projectId,
          name: "Start",
          trigger: { issueCreated: true },
          actions: [{ move: { statusId: t.inProgress } }],
        },
      },
    );
    const issue = await t.make("A");
    await queue.drain();
    expect((await t.read(issue.key)).statusId).toBe(t.backlog);
    const { automationRuns } = await t.asOwner.call<{
      automationRuns: { nodes: { outcome: string; error: string }[] };
    }>(Runs, { ruleId: createAutomationRule.id, projectId: t.projectId });
    expect(automationRuns.nodes).toEqual([
      { outcome: "failed", error: "workflow.errors.transition-not-allowed" },
    ]);
  });
});
