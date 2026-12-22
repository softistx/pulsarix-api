import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { QueueError } from "@softistx/redis";
import { engineDeps, stubQueue } from "~/automations";
import { CreateProject, Move, type Project, withProject } from "~/issues";
import { Archive } from "~/projects";
import { type AppTenancy, tenancy } from "../../config/db";
import { runTransitionEffects } from "./workflow.engine";
import { useWorkflowQueue, type WorkflowJob } from "./workflow.runs";
import type { WorkflowMongo } from "./workflow.service";
import { enqueueLostRuns, sweepLostRuns } from "./workflow.sweep";

const SetFlow = `mutation($projectId: ID!, $input: WorkflowInput!) {
  setWorkflow(projectId: $projectId, input: $input) { id }
}`;

// A queue that keeps what it is given; `states` are the jobs it says it stores.
const jobs: { job: WorkflowJob; id: string }[] = [];
const retried: string[] = [];
const states = new Map<string, string>();
let refused: string | null = null;
let restore: () => void;
let automations: ReturnType<typeof stubQueue>;
beforeEach(() => {
  jobs.length = 0;
  retried.length = 0;
  states.clear();
  refused = null;
  automations = stubQueue();
  restore = useWorkflowQueue({
    add: async (job, { id }) => {
      if (job.organisationId === refused) throw new Error("Redis is down");
      jobs.push({ job, id });
    },
    get: async (id) => {
      const state = states.get(id);
      return state ? { state } : undefined;
    },
    retry: async (id) => {
      retried.push(id);
    },
  });
});
afterEach(() => {
  restore();
  automations.restore();
});

// Later than the age from which a run without an outcome is taken as lost.
const later = () => new Date(Date.now() + 6 * 60_000);

// A project whose move to done comments, and the run of one such move, its job
// lost: nothing is left in the queue.
async function setup() {
  const t = await withProject();
  const move = async (project: Project) => {
    await t.asOwner.call(SetFlow, {
      projectId: project.id,
      input: {
        transitions: [
          {
            to: project.statuses[4]?.id,
            effects: [{ comment: { body: "Closed" } }],
          },
        ],
      },
    });
    const { createIssue } = await t.asOwner.call<{
      createIssue: { id: string };
    }>(
      `mutation($input: CreateIssueInput!) { createIssue(input: $input) { id } }`,
      { input: { projectId: project.id, title: "A" } },
    );
    await t.asOwner.call(Move, {
      id: createIssue.id,
      statusId: project.statuses[4]?.id,
      projectId: project.id,
    });
    const sent = jobs.splice(0)[0];
    if (!sent) throw new Error("no job");
    return sent;
  };
  const mongo = (await tenancy.databaseOf(
    t.organisation.id,
  )) as unknown as WorkflowMongo;
  const sweep = (now = later(), limit?: number) =>
    enqueueLostRuns(mongo, t.organisation.id, now, limit);
  return { ...t, move, sweep, lost: await move(t.project) };
}

describe("the sweep of lost workflow runs", () => {
  test("enqueues a lost run again under the same job id", async () => {
    const t = await setup();
    expect(await t.sweep()).toBe(1);
    expect(jobs).toEqual([t.lost]);
    expect(t.lost.id).toBe(`workflow-${t.lost.job.runId}`);
  });

  test("leaves a recent run alone", async () => {
    const t = await setup();
    expect(await t.sweep(new Date())).toBe(0);
    expect(jobs).toEqual([]);
  });

  test("leaves a finished run alone", async () => {
    const t = await setup();
    await runTransitionEffects(engineDeps, t.lost.job);
    expect(await t.sweep()).toBe(0);
    expect(jobs).toEqual([]);
  });

  test("an archived project's runs are left and take no place", async () => {
    const t = await setup();
    const { createProject } = await t.asOwner.call<{ createProject: Project }>(
      CreateProject,
      { input: { key: "DEF", name: "Beta" } },
    );
    const second = await t.move(createProject);
    await t.asOwner.call(Archive, { id: t.project.id });
    expect(await t.sweep(later(), 1)).toBe(1);
    expect(jobs).toEqual([second]);
  });

  test("puts a job that failed for good back", async () => {
    const t = await setup();
    states.set(t.lost.id, "failed");
    await t.sweep();
    expect(retried).toEqual([t.lost.id]);
    expect(jobs).toEqual([]);
  });

  test("tolerates a failed job put back meanwhile", async () => {
    const t = await setup();
    restore();
    restore = useWorkflowQueue({
      add: async () => {},
      get: async () => ({ state: "failed" }),
      retry: async () => {
        throw new QueueError(
          "NOT_FOUND",
          "workflow-runs",
          "no such failed job",
        );
      },
    });
    expect(await t.sweep()).toBe(1);
  });

  test("one organisation failing does not stop the others", async () => {
    const first = await setup();
    const second = await setup();
    refused = first.organisation.id;
    const eachTenant = async (
      work: (tenant: unknown, mongo: unknown) => Promise<number>,
    ) =>
      Promise.all(
        [first, second].map(async ({ organisation }) => {
          const tenant = { _id: { toHexString: () => organisation.id } };
          try {
            const mongo = await tenancy.databaseOf(organisation.id);
            return { ok: true, value: await work(tenant, mongo) };
          } catch (error) {
            return { ok: false, error };
          }
        }),
      );
    const logged: unknown[] = [];
    await expect(
      sweepLostRuns(
        { eachTenant } as unknown as Pick<AppTenancy, "eachTenant">,
        later(),
        (message) => logged.push(message),
      ),
    ).rejects.toThrow("1 organisation");
    expect(jobs).toEqual([second.lost]);
    expect(logged).toHaveLength(1);
  });
});
