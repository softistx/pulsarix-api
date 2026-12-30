import { describe, expect, test } from "bun:test";
import { authApp } from "~/auth";
import {
  AddComment,
  Count,
  type Counted,
  mention,
  setup,
} from "~/notifications";
import { coreMongo, tenancy } from "../../../config/db";
import { noDelivery, useDelivery } from "../notifications.delivery";
import {
  CLAIM_LEASE_MS,
  handOver,
  type NotificationsMongo,
  SWEEP_AFTER_MS,
  sweepHandOvers,
} from ".";

const kit = authApp();
const later = () => new Date(Date.now() + SWEEP_AFTER_MS + 60_000);

// A queue that refuses its first `refusals` jobs.
function refusing(refusals: number) {
  const queued: string[] = [];
  let left = refusals;
  const restore = useDelivery({
    ...noDelivery,
    dispatcher: {
      enqueue: async (job) => {
        if (left > 0) {
          left -= 1;
          throw new Error("queue down");
        }
        queued.push(JSON.stringify(job));
      },
    },
  });
  return { queued, restore };
}

// A row as a crash between the commit and the hand-over leaves it: written,
// with no notice.
async function crashed() {
  const t = await setup(kit);
  const created = await t.issue("Crashed");
  await t.asOwner.call(AddComment, {
    issueId: created.id,
    input: { body: mention(t.ada.id) },
  });
  const mongo = (await tenancy.databaseOf(
    t.organisation.id,
  )) as unknown as NotificationsMongo;
  const [row] = await mongo.db.notifications.findMany({
    filter: { issueKey: created.key },
  });
  if (!row) throw new Error("no notification was made");
  await coreMongo.db.notifyNotices.raw.deleteMany({ _id: row.id });
  await mongo.db.notifications.updateMany(
    { _id: row._id },
    { handedAt: null, claimedAt: null },
  );
  const deps = {
    core: coreMongo,
    mongo,
    organisationId: t.organisation.id,
  };
  const notices = () =>
    coreMongo.db.notifyNotices.count({ iss: t.organisation.id, ref: row.id });
  return { t, deps, row, notices };
}

describe("the hand-over to the notice centre", () => {
  test("the sweep makes exactly one notice of a row a crash left behind", async () => {
    const { t, deps, row, notices } = await crashed();
    // Too young: the request that wrote it may still be at it.
    await sweepHandOvers(deps);
    expect(await notices()).toBe(0);

    await sweepHandOvers(deps, later());
    await sweepHandOvers(deps, later());
    expect(await notices()).toBe(1);
    const [notice] = await t.inbox(t.ada.token);
    expect(notice?.id).toBe(row.id);
  });

  test("a sweep racing a hand-over makes one notice", async () => {
    const { deps, row, notices } = await crashed();
    await Promise.all([
      handOver(deps, row._id, later()),
      sweepHandOvers(deps, later()),
      handOver(deps, row._id, later()),
    ]);
    expect(await notices()).toBe(1);
  });

  test("a claim holds until it lapses, and a dead one that made the notice makes no second", async () => {
    const { deps, row, notices } = await crashed();
    const claimedAt = later();
    await deps.mongo.db.notifications.updateMany(
      { _id: row._id },
      { claimedAt },
    );
    expect(await handOver(deps, row._id, claimedAt)).toBe(false);
    expect(await notices()).toBe(0);

    const lapsed = new Date(claimedAt.getTime() + CLAIM_LEASE_MS + 1);
    expect(await handOver(deps, row._id, lapsed)).toBe(true);
    // Died after the notice, before the mark.
    await deps.mongo.db.notifications.updateMany(
      { _id: row._id },
      { handedAt: null, claimedAt: null },
    );
    expect(await handOver(deps, row._id, lapsed)).toBe(true);
    expect(await notices()).toBe(1);
  });

  test("a job the queue refused is queued again, on the same notice", async () => {
    const { deps, row, notices } = await crashed();
    const queue = refusing(1);
    try {
      expect(await handOver(deps, row._id, later())).toBe(true);
    } finally {
      queue.restore();
    }
    expect(queue.queued).toHaveLength(1);
    expect(await notices()).toBe(1);
    const handed = await deps.mongo.db.notifications.findById(row._id);
    expect(handed?.handedAt).not.toBeNull();
  });

  test("a queue that stays down leaves the row for the sweep, with one notice", async () => {
    const { deps, row, notices } = await crashed();
    const claimedAt = later();
    const queue = refusing(2);
    try {
      await expect(handOver(deps, row._id, claimedAt)).rejects.toThrow(
        "queue down",
      );
      const left = await deps.mongo.db.notifications.findById(row._id);
      expect(left?.handedAt ?? null).toBeNull();
      const lapsed = new Date(claimedAt.getTime() + CLAIM_LEASE_MS + 1);
      expect(await handOver(deps, row._id, lapsed)).toBe(true);
    } finally {
      queue.restore();
    }
    expect(queue.queued).toHaveLength(1);
    expect(await notices()).toBe(1);
  });

  test("a member who left is told nothing, and the row is closed", async () => {
    const { t, deps, row, notices } = await crashed();
    await t.asOwner.call(`mutation($id: ID!) { removeMember(id: $id) }`, {
      id: t.ada.id,
    });
    await sweepHandOvers(deps, later());
    expect(await notices()).toBe(0);
    const closed = await deps.mongo.db.notifications.findById(row._id);
    expect(closed?.handedAt).not.toBeNull();
  });

  test("a row read before its notice exists makes a read notice", async () => {
    const { t, deps, row } = await crashed();
    await t.as(t.ada.token).call(`mutation { markNoticesRead }`);
    await handOver(deps, row._id);
    const asAda = t.as(t.ada.token);
    expect((await asAda.call<Counted>(Count)).notices.unreadCount).toBe(0);
  });
});
