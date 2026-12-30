import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from "bun:test";
import { existsSync } from "node:fs";
import { dayIn } from "@softistx/alxia";
import { bindQueue } from "@softistx/redis";
import { startTestRedis, type TestRedis } from "@softistx/redis/testing";
import { RedisClient } from "bun";
import { automationsOn, CreateRule, engineDeps } from "~/automations";
import { withProject } from "~/issues";
import { tenancy } from "../../config/db";
import { addDays } from "../../core/shared/days";
import { enqueueDue } from "./automations.due";
import { type EngineDeps, runAutomations } from "./automations.engine";
import { useAutomationQueue } from "./automations.matcher";
import { automationRuns } from "./automations.queues";
import type { AutomationsMongo } from "./automations.validation";

// A real Redis server, as in src/config/redis.spec.ts: skipped where none is.
const binary =
  Bun.env["REDIS_BIN"] ??
  "node_modules/.cache/redis-memory-server/redis-binaries/stable/redis-server";
const real = existsSync(binary) ? describe : describe.skip;

real("a due job that failed for good", () => {
  let redis: TestRedis;
  let client: RedisClient;
  const closers: (() => unknown)[] = [];
  beforeAll(async () => {
    redis = await startTestRedis({ binary });
    client = new RedisClient(redis.uri);
    await client.connect();
  });
  afterEach(async () => {
    for (const close of closers.splice(0).reverse()) await close();
  });
  afterAll(async () => {
    client?.close();
    await redis?.stop();
  });

  // One attempt, so that one failure is for good.
  async function setup() {
    const queue = bindQueue(client, { ...automationRuns, attempts: 1 });
    closers.push(useAutomationQueue(queue));
    const t = await withProject();
    const on = automationsOn(t);
    const day = (offset: number) => addDays(dayIn("UTC", new Date()), offset);
    const noon = (offset: number) => new Date(`${day(offset)}T12:00:00Z`);
    const sweep = async () =>
      enqueueDue(
        (await tenancy.databaseOf(
          t.organisation.id,
        )) as unknown as AutomationsMongo,
        { id: t.organisation.id, timeZone: "UTC" },
        noon(2),
      );
    const work = (deps: EngineDeps) => {
      const worker = queue.work(({ data, attempt, attempts }) =>
        runAutomations(deps, data, { lastAttempt: attempt >= attempts }),
      );
      closers.push(() => worker.close());
      return worker;
    };
    const due = (title: string) =>
      t.make(title, { dueDate: noon(1).toISOString() });
    const id = (issueId: string) => `automation-due-${issueId}-${day(1)}`;
    const until = async (done: () => Promise<boolean>) => {
      for (let tries = 0; tries < 100; tries++) {
        if (await done()) return;
        await Bun.sleep(50);
      }
      throw new Error("not reached");
    };
    const failed = (issueId: string) =>
      until(async () => (await queue.get(id(issueId)))?.state === "failed");
    const active = (issueId: string) =>
      until(async () => (await queue.get(id(issueId)))?.state === "active");
    const gone = (issueId: string) =>
      until(async () => (await queue.get(id(issueId))) === undefined);
    const down: EngineDeps = {
      ...engineDeps,
      timeZone: async () => {
        throw new Error("down");
      },
    };
    // Fails on starting a second run: one rule has run, the next one has none.
    let runs = 0;
    const downAfterOne: EngineDeps = {
      ...engineDeps,
      now: () => {
        runs += 1;
        if (runs === 2) throw new Error("down");
        return new Date();
      },
    };
    const closing = (statusId: string) =>
      t.asOwner.call(CreateRule, {
        input: {
          projectId: t.project.id,
          name: "close",
          trigger: { dueDatePassed: true },
          actions: [{ move: { statusId } }],
        },
      });
    return {
      ...t,
      ...on,
      sweep,
      work,
      due,
      failed,
      gone,
      active,
      down,
      downAfterOne,
      closing,
    };
  }

  test("runs on a later sweep", async () => {
    const t = await setup();
    await t.rule({ dueDatePassed: true }, "one");
    await t.rule({ dueDatePassed: true }, "two");
    const { id } = await t.due("A");
    await t.sweep();
    const broken = t.work(t.down);
    await t.failed(id);
    await broken.close();
    expect(await t.comments(id)).toEqual([]);

    await t.sweep();
    t.work(engineDeps);
    await t.gone(id);
    expect(await t.comments(id)).toEqual(["one", "two"]);
    expect(await t.sweep()).toBe(0);
  }, 30_000);

  test("its other rules run after one closed the issue", async () => {
    const t = await setup();
    await t.closing(t.done);
    await t.rule({ dueDatePassed: true }, "two");
    const { id } = await t.due("A");
    await t.sweep();
    const broken = t.work(t.downAfterOne);
    await t.failed(id);
    await broken.close();
    expect(await t.comments(id)).toEqual([]);

    await t.sweep();
    t.work(engineDeps);
    await t.gone(id);
    expect(await t.comments(id)).toEqual(["two"]);
    expect(await t.sweep()).toBe(0);
  }, 30_000);

  test("a job still being retried is left as it is", async () => {
    const t = await setup();
    await t.rule({ dueDatePassed: true }, "one");
    const { id } = await t.due("A");
    await t.sweep();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    t.work({
      ...engineDeps,
      timeZone: async () => {
        await held;
        return "UTC";
      },
    });
    await t.active(id);
    await t.sweep();
    release();
    await t.gone(id);
    expect(await t.comments(id)).toEqual(["one"]);
  }, 30_000);
});
