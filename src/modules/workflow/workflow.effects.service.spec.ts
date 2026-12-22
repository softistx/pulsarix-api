import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { automationsOn, engineDeps, stubQueue } from "~/automations";
import { Move, withProject } from "~/issues";
import { stubWorkflowQueue } from "~/workflow";
import { runTransitionEffects } from "./workflow.engine";

const SetFlow = `mutation($projectId: ID!, $input: WorkflowInput!) {
  setWorkflow(projectId: $projectId, input: $input) { id }
}`;
const Runs = `query($projectId: ID!, $first: Int, $after: String) {
  workflowRuns(projectId: $projectId, first: $first, after: $after) {
    nodes { issueKey outcome error steps { action outcome errorCode } }
    endCursor hasNextPage
  }
}`;
const ReadIssue = `query($key: String!) { issue(key: $key) { assigneeId dueDate } }`;

interface Page {
  workflowRuns: {
    nodes: {
      issueKey: string;
      outcome: string;
      error: string | null;
      steps: { action: string; outcome: string }[];
    }[];
    endCursor: string | null;
    hasNextPage: boolean;
  };
}

let queue: ReturnType<typeof stubWorkflowQueue>;
let automations: ReturnType<typeof stubQueue>;
beforeEach(() => {
  queue = stubWorkflowQueue();
  automations = stubQueue();
});
afterEach(() => {
  queue.restore();
  automations.restore();
});

async function setup() {
  const t = await withProject();
  const projectId = t.project.id;
  const on = automationsOn(t);
  await t.asOwner.call(SetFlow, {
    projectId,
    input: {
      transitions: [
        {
          to: t.done,
          effects: [
            { comment: { body: "Closed" } },
            { setField: { dueInDays: 1 } },
            { assign: { memberId: t.owner.id } },
          ],
        },
      ],
    },
  });
  const move = (id: string) =>
    t.asOwner.call(Move, { id, statusId: t.done, projectId });
  const runs = async (more: object = {}) =>
    (await t.asOwner.call<Page>(Runs, { projectId, ...more })).workflowRuns;
  const read = async (key: string) =>
    (
      await t.asOwner.call<{
        issue: { assigneeId: string | null; dueDate: string | null };
      }>(ReadIssue, { key })
    ).issue;
  return { ...t, ...on, move, runs, read };
}

describe("a transition's effects", () => {
  test("run after the move, once, and are logged", async () => {
    const t = await setup();
    await t.rule({ fieldChanged: { field: "assigneeId" } }, "echo");
    const issue = await t.make("A");
    await t.move(issue.id);
    expect(queue.jobs).toHaveLength(1);
    expect((await t.runs()).nodes).toEqual([]);
    automations.jobs.splice(0);
    const [job] = queue.jobs;
    if (!job) throw new Error("no job");
    await runTransitionEffects(engineDeps, job);
    await runTransitionEffects(engineDeps, job);
    expect(await t.comments(issue.id)).toEqual(["Closed"]);
    expect((await t.read(issue.key)).assigneeId).toBe(t.owner.id);
    expect((await t.runs()).nodes).toEqual([
      {
        issueKey: issue.key,
        outcome: "done",
        error: null,
        steps: [
          { action: "comment", outcome: "done", errorCode: null },
          { action: "setField", outcome: "done", errorCode: null },
          { action: "assign", outcome: "done", errorCode: null },
        ] as never,
      },
    ]);
    // The effects' own changes set off no automation rule.
    expect(automations.jobs).toEqual([]);
  });

  test("resume after the last recorded step on a retry", async () => {
    const t = await setup();
    const issue = await t.make("A");
    await t.move(issue.id);
    const [job] = queue.jobs;
    if (!job) throw new Error("no job");
    const down = {
      ...engineDeps,
      now: (): Date => {
        throw new Error("down");
      },
    };
    await expect(runTransitionEffects(down, job)).rejects.toThrow("down");
    expect((await t.runs()).nodes).toEqual([]);
    await runTransitionEffects(engineDeps, job);
    expect(await t.comments(issue.id)).toEqual(["Closed"]);
    expect((await t.runs()).nodes[0]?.outcome).toBe("done");
  });

  test("close the run as interrupted after the last attempt", async () => {
    const t = await setup();
    const issue = await t.make("A");
    await t.move(issue.id);
    const [job] = queue.jobs;
    if (!job) throw new Error("no job");
    const down = {
      ...engineDeps,
      now: (): Date => {
        throw new Error("down");
      },
    };
    await expect(
      runTransitionEffects(down, job, { lastAttempt: true }),
    ).rejects.toThrow("down");
    expect((await t.runs()).nodes).toMatchObject([
      { outcome: "failed", error: "automations.errors.interrupted" },
    ]);
  });

  test("are not recorded for a reorder, and the log pages", async () => {
    const t = await setup();
    const a = await t.make("A");
    const b = await t.make("B");
    await t.move(a.id);
    await t.move(a.id);
    await t.move(b.id);
    expect(queue.jobs).toHaveLength(2);
    for (const job of queue.jobs) await runTransitionEffects(engineDeps, job);
    const first = await t.runs({ first: 1 });
    expect(first.nodes.map((run) => run.issueKey)).toEqual([b.key]);
    expect(first.hasNextPage).toBe(true);
    const next = await t.runs({ first: 1, after: first.endCursor });
    expect(next.nodes.map((run) => run.issueKey)).toEqual([a.key]);
    expect(next.hasNextPage).toBe(false);
  });
});
