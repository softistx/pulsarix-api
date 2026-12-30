import { NotifyError, type Recipient } from "@softistx/notify";
import type { ObjectId } from "mongodb";
import type { CoreMongo } from "../../../config/db";
import { realtime } from "../../../config/redis";
import { runAfterCommit } from "../../../core/shared/after-commit";
import { boundDelivery } from "../notifications.delivery";
import { stillMembers } from "../notifications.members";
import type { NotificationDocument } from "../notifications.model";
import { inCall, noticeCentre } from "../notifications.notices";
import { noticeData } from "../notifications.utils";
import type { NotificationsMongo } from "./notices.service";

// How long a claim holds: past it, whoever claimed is taken for dead.
export const CLAIM_LEASE_MS = 5 * 60_000;
// A row younger than this is left to the request that wrote it.
export const SWEEP_AFTER_MS = 2 * 60_000;
export const SWEEP_BATCH = 200;

export interface HandOver {
  core: CoreMongo;
  mongo: NotificationsMongo;
  organisationId: string;
}

const pending = { handedAt: { $type: "null" } };

// Takes the row for this caller alone; false when it is handed over already or
// another holds it.
async function claim(mongo: NotificationsMongo, rowId: ObjectId, now: Date) {
  const lapsed = new Date(now.getTime() - CLAIM_LEASE_MS);
  const claimed = await mongo.db.notifications.updateMany(
    {
      _id: rowId,
      ...pending,
      $or: [{ claimedAt: null }, { claimedAt: { $lt: lapsed } }],
    } as never,
    { claimedAt: now },
  );
  return claimed === 1;
}

// Makes the notice of the row, with the row's id and date, and queues its
// delivery. The centre stores the notice before it queues, so a hand-over that
// failed or died between the two left a notice nobody delivers: it is made anew.
// What was queued already keeps its job id, so nothing is sent twice.
async function deliver(
  core: CoreMongo,
  recipient: Recipient,
  row: NotificationDocument,
) {
  await core.db.notifyNotices.raw.deleteMany({ _id: row.id });
  try {
    await inCall({ id: row.id, at: row.createdAt }, () =>
      noticeCentre(core).notify(recipient, {
        type: row.kind,
        ref: row.id,
        data: noticeData(row),
      }),
    );
  } catch (error) {
    // The notice is stored and some of its jobs were not queued: those are
    // queued again. Should that fail too, the sweep takes the row up later.
    if (!(error instanceof NotifyError && error.code === "enqueue-failed")) {
      throw error;
    }
    for (const job of error.failedJobs ?? []) {
      await boundDelivery().dispatcher.enqueue(job);
    }
  }
}

// Read before its notice existed ("mark all"): the notice says so too. Then
// the live event, with the unread count read from committed state.
async function announce(
  { core, mongo, organisationId }: HandOver,
  recipient: Recipient,
  rowId: ObjectId,
) {
  const row = await mongo.db.notifications.findById(rowId);
  if (!row) return;
  const { store } = noticeCentre(core);
  if (row.readAt) await store.markRead(recipient, [row.id], row.readAt);
  const unreadCount = await store.countUnread(recipient);
  await realtime.channels.notificationReceived.publish({
    organisationId,
    memberId: row.recipientId,
    notificationId: row.id,
    kind: row.kind,
    unreadCount,
  });
}

// Hands one committed row to the notice centre, once.
export async function handOver(
  deps: HandOver,
  rowId: ObjectId,
  now = new Date(),
): Promise<boolean> {
  const { core, mongo, organisationId } = deps;
  if (!(await claim(mongo, rowId, now))) return false;
  const row = await mongo.db.notifications.findById(rowId);
  if (!row) return false;
  const recipient = { iss: organisationId, sub: row.recipientId };
  await deliver(core, recipient, row);
  await mongo.db.notifications.updateMany({ _id: rowId }, { handedAt: now });
  await runAfterCommit([() => announce(deps, recipient, rowId)]);
  return true;
}

// Repairs what a crash left between the commit and the hand-over. Who left the
// organisation meanwhile is told nothing, and their row is closed.
export async function sweepHandOvers(
  deps: HandOver,
  now = new Date(),
): Promise<void> {
  const before = new Date(now.getTime() - SWEEP_AFTER_MS);
  const stale = await deps.mongo.db.notifications.findMany({
    filter: { ...pending, createdAt: { $lt: before } } as never,
    sort: { createdAt: 1 },
    limit: SWEEP_BATCH,
  });
  if (stale.length === 0) return;
  const kept = await stillMembers(deps.organisationId, stale);
  const members = new Set(kept.map((row) => row.id));
  const gone = stale.filter((row) => !members.has(row.id));
  if (gone.length > 0) {
    await deps.mongo.db.notifications.updateMany(
      { _id: { $in: gone.map((row) => row._id) } },
      { handedAt: now },
    );
  }
  await runAfterCommit(
    kept.map((row) => async () => {
      await handOver(deps, row._id, now);
    }),
  );
}
