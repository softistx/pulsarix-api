import { describe, expect, test } from "bun:test";
import { ObjectId } from "mongodb";
import { List as Notices } from "~/notifications";
import { tracked } from "~/time-entries";
import { Start, startedAgo, timersOn, trackingDatabase } from "~/timers";
import { remindLongTimers } from "../time-tracking.server";
import { TimerReminderService } from "./timer-reminder.service";

const HOURS = 3600;

interface Told {
  notices: { edges: { node: { kind: string; issueKey: string } }[] };
}

async function running(seconds: number) {
  const base = await tracked();
  await base.asMember.call(Start, { issueId: base.issue.id });
  await startedAgo(base.organisation.id, base.member.id, seconds);
  // This organisation only: others of the test database are left alone.
  const mongo = await trackingDatabase(base.organisation.id);
  const sweep = (member = true) =>
    new TimerReminderService(mongo, {
      organisationId: base.organisation.id,
      isMember: async () => member,
    }).remind(new Date());
  const kinds = async () => {
    await base.kit.settled();
    const { notices } = await base.asMember.call<Told>(Notices);
    return notices.edges.map((edge) => edge.node.kind);
  };
  return { ...base, sweep, kinds };
}

describe("long timer reminder", () => {
  test("tells the owner once, even run twice at once", async () => {
    const { sweep, kinds } = await running(11 * HOURS);
    const told = await Promise.all([sweep(), sweep()]);
    expect(told[0] + told[1]).toBe(1);
    expect(await sweep()).toBe(0);
    expect(await kinds()).toEqual(["timerRunning"]);
  });

  test("leaves a timer under ten hours alone", async () => {
    const { sweep, kinds } = await running(9 * HOURS);
    expect(await sweep()).toBe(0);
    expect(await kinds()).toEqual([]);
  });

  test("removes the timer of someone who left", async () => {
    const { sweep, organisation } = await running(11 * HOURS);
    expect(await sweep(false)).toBe(0);
    expect(await timersOn(organisation.id)).toHaveLength(0);
  });

  test("the sweep skips suspended organisations and tracking off", async () => {
    const asked: string[] = [];
    const tenants = [
      { _id: new ObjectId(), timeTracking: false },
      { _id: new ObjectId(), timeTracking: true, suspendedAt: new Date() },
    ];
    const organisations = {
      eachTenant: async (
        run: (tenant: unknown, mongo: unknown) => Promise<number>,
      ) =>
        Promise.all(
          tenants.map(async (tenant) => ({
            tenant,
            ok: true,
            value: await run(tenant, {}),
          })),
        ),
    } as unknown as Parameters<typeof remindLongTimers>[0];
    const told = await remindLongTimers(organisations, async (id) => {
      asked.push(id);
      return true;
    });
    expect(told).toBe(0);
    expect(asked).toEqual([]);
  });
});
