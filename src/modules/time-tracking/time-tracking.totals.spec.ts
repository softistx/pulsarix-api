import { describe, expect, test } from "bun:test";
import { toObjectId } from "@softistx/mongo";
import { codeOf } from "~/http";
import { Delete } from "~/issues";
import { Enable, Log, MoveTime, today, tracked } from "~/time-entries";
import { tenancy } from "../../config/db";
import { issueChanged } from "../issues/public";
import type { TimeTrackingMongo } from "./time-tracking.service";

describe("time totals", () => {
  test("own, with sub-tickets, mine and what is left of the estimate", async () => {
    const { asOwner, asMember, asViewer, make, log, times } = await tracked();
    const parent = await make({ estimateHours: 1 });
    const child = await make({ type: "subTask", parentId: parent });
    await log(asMember, parent, { durationSeconds: 1200 });
    await log(asOwner, parent, { durationSeconds: 600 });
    await log(asOwner, child, { durationSeconds: 3600 });
    expect(await times(asMember, parent)).toEqual({
      ownSeconds: 1800,
      totalSeconds: 5400,
      mySeconds: 1200,
      remainingSeconds: 1800,
    });
    expect(await times(asViewer, child)).toEqual({
      ownSeconds: 3600,
      totalSeconds: 3600,
      mySeconds: 0,
      remainingSeconds: null,
    });
    await log(asOwner, parent, { durationSeconds: 3600 });
    expect((await times(asOwner, parent))?.remainingSeconds).toBe(0);
  });

  test("off by default: nothing is read or written, and the entries stay", async () => {
    const { asOwner, issue, log, times } = await tracked(false);
    const input = { date: today(), durationSeconds: 600 };
    const off = await asOwner.attempt(Log, { issueId: issue.id, input });
    expect(codeOf(off)).toBe("time-tracking.errors.disabled");
    expect(await times(asOwner, issue.id)).toBeNull();
    await asOwner.call(Enable, { on: true });
    await log(asOwner, issue.id);
    await asOwner.call(Enable, { on: false });
    expect(await times(asOwner, issue.id)).toBeNull();
    await asOwner.call(Enable, { on: true });
    expect((await times(asOwner, issue.id))?.ownSeconds).toBe(600);
  });

  test("an issue that holds time is not deleted until it is moved", async () => {
    const { asOwner, asMember, projectId, issue, make, log, times } =
      await tracked();
    const target = await make();
    await log(asMember, issue.id);
    const remove = { id: issue.id, projectId };
    const refused = await asOwner.attempt(Delete, remove);
    expect(codeOf(refused)).toBe("time-tracking.errors.issue-holds-time");
    const move = { from: issue.id, to: target };
    const notMine = await asMember.attempt(MoveTime, move);
    expect(codeOf(notMine)).toBe("auth.errors.forbidden");
    const same = await asOwner.attempt(MoveTime, {
      from: target,
      to: target,
    });
    expect(codeOf(same)).toBe("time-tracking.errors.same-issue");
    await asOwner.call(MoveTime, move);
    expect((await times(asOwner, target))?.ownSeconds).toBe(600);
    await asOwner.call(Delete, remove);
  });

  test("the entries follow an issue that changes project", async () => {
    const { asOwner, organisation, owner, issue, log } = await tracked();
    await log(asOwner, issue.id);
    const mongo = (await tenancy.databaseOf(
      organisation.id,
    )) as unknown as TimeTrackingMongo;
    const found = await mongo.db.issues.findById(toObjectId(issue.id));
    if (!found) throw new Error("no issue");
    const projectId = toObjectId(
      crypto.randomUUID().replaceAll("-", "").slice(0, 24),
    );
    await issueChanged(mongo as never, {
      verb: "updated",
      issue: { ...found, projectId },
      actorId: owner.id,
      organisationId: organisation.id,
      changes: [{ field: "projectId", from: "a", to: "b" }],
    });
    const [entry] = await mongo.db.timeEntries.findMany({
      filter: { issueId: found._id },
    });
    expect(entry?.projectId.toHexString()).toBe(projectId.toHexString());
  });
});
