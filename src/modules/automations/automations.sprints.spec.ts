import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { automationsOn, LastRuns, stubQueue } from "~/automations";
import { withSprints } from "~/sprints";
import { tenancy } from "../../config/db";
import { enqueueSprintAutomations } from "./automations.matcher";
import { SPRINT_EVENT_ISSUES } from "./automations.rules";

let queue: ReturnType<typeof stubQueue>;
beforeEach(() => {
  queue = stubQueue();
});
afterEach(() => queue.restore());

async function setup() {
  const t = await withSprints();
  const sprint = await t.sprint();
  const a = await t.make("A");
  const b = await t.make("B");
  const finished = await t.make("C", { statusId: t.done });
  const outside = await t.make("D");
  await t.plan([a, b, finished], sprint.id);
  return {
    ...t,
    ...automationsOn(t),
    current: sprint,
    a,
    b,
    finished,
    outside,
  };
}

describe("the sprint triggers", () => {
  test("start and close act on the sprint's issues, moved ones included", async () => {
    const t = await setup();
    const started = await t.rule({ sprintStarted: true }, "started");
    await t.rule({ sprintClosed: true }, "closed");
    await t.start(t.current.id);
    expect(queue.jobs).toHaveLength(3);
    await queue.drain();
    await t.close(t.current.id);
    expect(queue.jobs).toHaveLength(3);
    await queue.drain();
    for (const issue of [t.a, t.b, t.finished]) {
      expect((await t.comments(issue.id)).toSorted()).toEqual([
        "closed",
        "started",
      ]);
    }
    expect(await t.comments(t.outside.id)).toEqual([]);
    const { project } = await t.asOwner.call<{
      project: {
        automationRules: {
          id: string;
          lastRun: { issueKey: string; outcome: string } | null;
        }[];
      };
    }>(LastRuns, { key: "SPR" });
    expect(
      project.automationRules.find((r) => r.id === started)?.lastRun?.outcome,
    ).toBe("done");
  });

  test("no job without an enabled rule of the event", async () => {
    const t = await setup();
    await t.rule({ sprintClosed: true }, "closed");
    await t.start(t.current.id);
    expect(queue.jobs).toEqual([]);
    const { project } = await t.asOwner.call<{
      project: { automationRules: { lastRun: object | null }[] };
    }>(LastRuns, { key: "SPR" });
    expect(project.automationRules.map((r) => r.lastRun)).toEqual([null]);
  });

  test("an event past the cap is cut, and says so", async () => {
    const t = await setup();
    await t.rule({ sprintStarted: true }, "started");
    const logged: string[] = [];
    const after = await enqueueSprintAutomations(
      await tenancy.databaseOf(t.organisation.id),
      {
        organisationId: t.organisation.id,
        projectId: new ObjectId(t.project.id),
        sprintId: new ObjectId(),
        event: "started",
        issueIds: Array.from(
          { length: SPRINT_EVENT_ISSUES + 2 },
          () => new ObjectId(),
        ),
      },
      (message) => logged.push(message),
    );
    await after?.();
    expect(queue.jobs).toHaveLength(SPRINT_EVENT_ISSUES);
    expect(logged).toEqual([expect.stringContaining("2 issue(s) beyond")]);
  });
});
