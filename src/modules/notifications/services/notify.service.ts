import type { ObjectId } from "mongodb";
import { runAfterCommit } from "../../../core/shared/after-commit";
import { exhausted } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import type { NotificationKind } from "../notifications.model";
import { TITLE_CLIP } from "../notifications.utils";
import type { NotificationsMongo } from "./notices.service";
import { publisher } from "./record.service";

// Members told by something other than a journalled change of their own (an
// automation rule). One row per recipient and `dedupeKey`: asking again tells
// nobody twice.
export interface MembersNotice {
  organisationId: string;
  // `automation` when left out.
  kind?: NotificationKind;
  recipientIds: readonly string[];
  actorId: string;
  activityId: ObjectId | null;
  dedupeKey: string;
  issue: {
    _id: ObjectId;
    projectId: ObjectId;
    key: string;
    title: string;
  };
}

// Writes the notifications in the caller's transaction; the caller announces
// what it answers once that transaction has committed.
export async function writeMembersNotice(
  tx: NotificationsMongo,
  notice: MembersNotice,
) {
  const { recipientIds, dedupeKey, issue } = notice;
  const known = await tx.db.notifications.findMany({
    filter: { dedupeKey, recipientId: { $in: [...recipientIds] } },
  });
  const told = new Set(known.map((row) => row.recipientId));
  const fresh = [...new Set(recipientIds)].filter((id) => !told.has(id));
  if (fresh.length === 0) return [];
  return tx.db.notifications.createMany(
    fresh.map((recipientId) => ({
      recipientId,
      kind: notice.kind ?? "automation",
      dedupeKey,
      activityId: notice.activityId,
      projectId: issue.projectId,
      issueId: issue._id,
      issueKey: issue.key,
      issueTitle: issue.title.slice(0, TITLE_CLIP),
      actorId: notice.actorId,
      commentId: null,
    })),
  );
}

// Publishes the live events of committed rows and schedules their digests.
export async function announceNotices(
  created: Awaited<ReturnType<typeof writeMembersNotice>>,
  organisationId: string,
): Promise<void> {
  if (created.length === 0) return;
  await runAfterCommit([publisher(created, organisationId)]);
}

// Writes the notifications, then announces them. `mongo` is the organisation's
// handle (not a transaction).
export async function notifyMembers(
  mongo: NotificationsMongo,
  notice: MembersNotice,
): Promise<void> {
  const created = await retryWriteConflicts(
    () =>
      mongo.transaction((tx) =>
        writeMembersNotice(tx as NotificationsMongo, notice),
      ),
    exhausted,
  );
  await announceNotices(created, notice.organisationId);
}
