import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { dayIn } from "@softistx/alxia";
import {
  automationsOn,
  engineDeps,
  stubQueue,
  UpdateRule,
} from "~/automations";
import { withProject } from "~/issues";
import { Archive } from "~/projects";
import { tenancy } from "../../config/db";
import { addDays } from "../../core/shared/days";
import { enqueueDue } from "./automations.due";
import { runAutomations } from "./automations.engine";
import type { AutomationsMongo } from "./automations.validation";

const Update = `mutation($id: ID!, $input: UpdateIssueInput!, $projectId: ID!) {
  updateIssue(id: $id, input: $input, projectId: $projectId) { id }
}`;
const Move = `mutation($id: ID!, $statusId: ID!, $projectId: ID!) {
  moveIssue(id: $id, statusId: $statusId, projectId: $projectId) { id }
}`;

let queue: ReturnType<typeof stubQueue>;
beforeEach(() => {
  queue = stubQueue();
});
afterEach(() => queue.restore());

// A rule made today, and days counted from today: a due date ahead of the rule,
// swept from a later instant.
async function setup() {
  const t = await withProject();
  const on = automationsOn(t);
  const today = dayIn("UTC", new Date());
  const day = (offset: number) => addDays(today, offset);
  const noon = (offset: number) => new Date(`${day(offset)}T12:00:00Z`);
  const sweep = async (offset: number, timeZone = "UTC") =>
    enqueueDue(
      (await tenancy.databaseOf(
        t.organisation.id,
      )) as unknown as AutomationsMongo,
      { id: t.organisation.id, timeZone },
      noon(offset),
    );
  const due = (title: string, offset: number) =>
    t.make(title, { dueDate: noon(offset).toISOString() });
  const change = (id: string, input: object) =>
    t.asOwner.call(Update, { id, input, projectId: t.project.id });
  const move = (id: string, statusId: string) =>
    t.asOwner.call(Move, { id, statusId, projectId: t.project.id });
  return { ...t, ...on, day, noon, sweep, due, change, move };
}

describe("the due date passed trigger", () => {
  test("fires once per due date, however often the job runs", async () => {
    const t = await setup();
    await t.rule({ dueDatePassed: true }, "late");
    const { id } = await t.due("A", 1);
    expect(await t.sweep(1)).toBe(0);
    expect(await t.sweep(2)).toBe(1);
    const [job] = queue.jobs;
    if (!job) throw new Error("no job");
    await queue.drain();
    await runAutomations(engineDeps, job);
    expect(await t.sweep(2)).toBe(0);
    expect(await t.comments(id)).toEqual(["late"]);
  });

  test("a moved due date fires again", async () => {
    const t = await setup();
    await t.rule({ dueDatePassed: true }, "late");
    const { id } = await t.due("A", 1);
    await t.sweep(2);
    await queue.drain();
    await t.change(id, { dueDate: t.noon(3).toISOString() });
    expect(await t.sweep(4)).toBe(1);
    await queue.drain();
    expect(await t.comments(id)).toEqual(["late", "late"]);
  });

  test("done issues do not fire, even once enqueued", async () => {
    const t = await setup();
    await t.rule({ dueDatePassed: true }, "late");
    const finished = await t.due("A", 1);
    await t.move(finished.id, t.done);
    const later = await t.due("B", 1);
    expect(await t.sweep(2)).toBe(1);
    await t.move(later.id, t.done);
    await queue.drain();
    expect(await t.comments(finished.id)).toEqual([]);
    expect(await t.comments(later.id)).toEqual([]);
  });

  test("an archived project does not fire", async () => {
    const t = await setup();
    await t.rule({ dueDatePassed: true }, "late");
    await t.due("A", 1);
    await t.asOwner.call(Archive, { id: t.project.id });
    expect(await t.sweep(2)).toBe(0);
  });

  test("a rule that moves the issue to done does not stop the next one", async () => {
    const t = await setup();
    await t.asOwner.call(
      `mutation($input: CreateAutomationRuleInput!) {
      createAutomationRule(input: $input) { id }
    }`,
      {
        input: {
          projectId: t.project.id,
          name: "close",
          trigger: { dueDatePassed: true },
          actions: [{ move: { statusId: t.done } }],
        },
      },
    );
    await t.rule({ dueDatePassed: true }, "late");
    const { id } = await t.due("A", 1);
    await t.sweep(2);
    await queue.drain();
    expect(await t.comments(id)).toEqual(["late"]);
  });

  test("looks three days back, and never before the rule was armed", async () => {
    const t = await setup();
    await t.due("Old", -1);
    const ruleId = await t.rule({ dueDatePassed: true }, "late");
    expect(await t.sweep(0)).toBe(0);
    await t.due("Ahead", 1);
    expect(await t.sweep(5)).toBe(0);
    expect(await t.sweep(4)).toBe(1);
    queue.jobs.length = 0;
    await t.asOwner.call(UpdateRule, {
      id: ruleId,
      projectId: t.project.id,
      input: { enabled: false },
    });
    expect(await t.sweep(2)).toBe(0);
  });

  test("the day is the organisation's, not UTC's", async () => {
    const t = await setup();
    await t.rule({ dueDatePassed: true }, "late");
    // 02:00 UTC is still the evening before in Toronto.
    await t.make("A", { dueDate: `${t.day(3)}T02:00:00Z` });
    expect(await t.sweep(3)).toBe(0);
    expect(await t.sweep(3, "America/Toronto")).toBe(1);
  });
});
