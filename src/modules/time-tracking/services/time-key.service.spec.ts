import { describe, expect, test } from "bun:test";
import { codeOf } from "~/http";
import { History, Log, Remove, today, tracked } from "~/time-entries";

const key = () => crypto.randomUUID();

const timeRows = async (
  client: Awaited<ReturnType<typeof tracked>>["asMember"],
  issueId: string,
) => {
  const { activity } = await client.call<{
    activity: { nodes: { changes: { field: string }[] }[] };
  }>(History, { issueId });
  return activity.nodes.filter((node) =>
    node.changes.some((change) => change.field === "time"),
  ).length;
};

describe("logTime's idempotency key", () => {
  test("a retry answers the entry, writing nothing more", async () => {
    const { asMember, issue, log, times } = await tracked();
    const idempotencyKey = key();
    const entry = await log(asMember, issue.id, { idempotencyKey });
    const again = await log(asMember, issue.id, {
      idempotencyKey,
      durationSeconds: 900,
    });
    expect(again).toEqual(entry);
    expect((await times(asMember, issue.id))?.ownSeconds).toBe(600);
    expect(await timeRows(asMember, issue.id)).toBe(1);
  });

  test("two sends at once give one entry", async () => {
    const { asMember, issue, log, times } = await tracked();
    for (let round = 1; round <= 3; round++) {
      const idempotencyKey = key();
      const [first, second] = await Promise.all([
        log(asMember, issue.id, { idempotencyKey }),
        log(asMember, issue.id, { idempotencyKey }),
      ]);
      expect(second.id).toBe(first.id);
      expect((await times(asMember, issue.id))?.ownSeconds).toBe(600 * round);
      expect(await timeRows(asMember, issue.id)).toBe(round);
    }
  });

  test("the key is its sender's, in one organisation", async () => {
    const { asMember, asAdmin, issue, log } = await tracked();
    const other = await tracked();
    const idempotencyKey = key();
    const entry = await log(asMember, issue.id, { idempotencyKey });
    const admins = await log(asAdmin, issue.id, { idempotencyKey });
    const elsewhere = await log(other.asMember, other.issue.id, {
      idempotencyKey,
    });
    expect(new Set([entry.id, admins.id, elsewhere.id]).size).toBe(3);
  });

  test("a deleted entry frees its key", async () => {
    const { asMember, issue, log } = await tracked();
    const idempotencyKey = key();
    const entry = await log(asMember, issue.id, { idempotencyKey });
    await asMember.call(Remove, { id: entry.id });
    const next = await log(asMember, issue.id, { idempotencyKey });
    expect(next.id).not.toBe(entry.id);
  });

  test("without a key every send writes an entry", async () => {
    const { asMember, issue, log, times } = await tracked();
    const first = await log(asMember, issue.id);
    const second = await log(asMember, issue.id);
    expect(second.id).not.toBe(first.id);
    expect((await times(asMember, issue.id))?.ownSeconds).toBe(1200);
  });

  test("a key is 8 to 64 letters, digits, - or _", async () => {
    const { asMember, issue } = await tracked();
    for (const idempotencyKey of ["short", "a".repeat(65), "not a key!"]) {
      const refused = await asMember.attempt(Log, {
        issueId: issue.id,
        input: { date: today(), durationSeconds: 600, idempotencyKey },
      });
      expect(codeOf(refused)).toBeDefined();
    }
  });

  test("the ticket is not read again on a retry", async () => {
    const { asMember, issue, log, make, times } = await tracked();
    const idempotencyKey = key();
    const entry = await log(asMember, issue.id, { idempotencyKey });
    const otherId = await make();
    const again = await log(asMember, otherId, { idempotencyKey });
    expect(again.id).toBe(entry.id);
    expect((await times(asMember, otherId))?.ownSeconds).toBe(0);
  });
});
