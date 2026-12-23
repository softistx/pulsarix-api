import type { ObjectId } from "mongodb";
import { runAfterCommit } from "../../../core/shared/after-commit";
import { exhausted } from "../../../core/shared/errors";
import { retryWriteConflicts } from "../../../core/shared/locked";
import { TITLE_CLIP } from "../notifications.utils";
import type { NotificationsMongo } from "./notices.service";
import { publisher } from "./record.service";

// Members told by something other than a journalled change of their own (an
// automation rule). One row per recipient and `dedupeKey`: asking again tells
// nobody twice.
export interface MembersNotice {
  organisationId: string;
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

// Writes the notifications, then publishes their live events and schedules the
// digests. `mongo` is the organisation's handle (not a transaction).
export async function notifyMembers(
  mongo: NotificationsMongo,
  notice: MembersNotice,
): Promise<void> {
  const { recipientIds, dedupeKey, issue } = notice;
  const created = await retryWriteConflicts(
    () =>
      mongo.transaction(async (tx) => {
        const known = await tx.db.notifications.findMany({
          filter: { dedupeKey, recipientId: { $in: [...recipientIds] } },
        });
        const told = new Set(known.map((row) => row.recipientId));
        const fresh = [...new Set(recipientIds)].filter((id) => !told.has(id));
        if (fresh.length === 0) return [];
        return tx.db.notifications.createMany(
          fresh.map((recipientId) => ({
            recipientId,
            kind: "automation" as const,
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
      }),
    exhausted,
  );
  if (created.length === 0) return;
  await runAfterCommit([publisher(created, notice.organisationId)]);
}
