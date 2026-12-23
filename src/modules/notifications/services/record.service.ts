import {
  type AfterCommit,
  runAfterCommit,
} from "../../../core/shared/after-commit";
import type { ActivityRecorded } from "../../activity/public";
import { stillMembers } from "../notifications.members";
import type { NotificationKind } from "../notifications.model";
import { recipientsOf } from "../notifications.rules";
import { scheduleDigest } from "./digest.service";
import { handOver } from "./hand-over.service";
import type { NotificationsMongo } from "./notices.service";

export const TITLE_CLIP = 200;

type Wanted = {
  recipientId: string;
  kind: NotificationKind;
  dedupeKey: string;
};
type Created = Awaited<
  ReturnType<NotificationsMongo["db"]["notifications"]["createMany"]>
>;

// The recipients the rules name for a journalled change, less the ones who
// have the row already (the same mention seen again on an edit).
async function freshRecipients(
  mongo: NotificationsMongo,
  recorded: ActivityRecorded,
): Promise<Wanted[]> {
  const { activity, issue, comment } = recorded;
  const recipients = recipientsOf({
    verb: activity.verb,
    actorId: activity.actorId,
    assigneeId: issue.assigneeId,
    watcherIds: issue.watcherIds,
    changes: recorded.changes,
    mentionIds: comment?.mentionIds ?? [],
  });
  if (recipients.size === 0) return [];

  const dedupeKey = (kind: NotificationKind) =>
    kind === "mention" && comment
      ? `mention:${comment.id}`
      : `activity:${activity.id}`;
  const wanted = [...recipients].map(([recipientId, kind]) => ({
    recipientId,
    kind,
    dedupeKey: dedupeKey(kind),
  }));
  // A concurrent transaction inserting the same row is a write conflict, which
  // the writer retries (retryWriteConflicts), and the retry finds the row here.
  const known = await mongo.db.notifications.findMany({
    filter: {
      $or: wanted.map(({ recipientId, dedupeKey }) => ({
        recipientId,
        dedupeKey,
      })),
    },
  });
  const seen = new Set(
    known.map((row) => `${row.recipientId}\n${row.dedupeKey}`),
  );
  return wanted.filter(
    ({ recipientId, dedupeKey }) => !seen.has(`${recipientId}\n${dedupeKey}`),
  );
}

// The work for after the commit, for each new row: its hand-over to the notice
// centre, which publishes the live event (a sweep repairs what a crash or a
// failure leaves), and the digest of its recipient. Each piece alone.
export function publisher(
  created: Created,
  organisationId: string,
): AfterCommit {
  return () =>
    runAfterCommit(
      created.map((row) => async () => {
        // The transaction's handle is closed by now: a fresh one.
        // (Imported here: loading the schema must not open MongoDB.)
        const { coreMongo, tenancy } = await import("../../../config/db");
        const after = (await tenancy.databaseOf(
          organisationId,
        )) as unknown as NotificationsMongo;
        await runAfterCommit([
          async () => {
            await handOver(
              { core: coreMongo, mongo: after, organisationId },
              row._id,
            );
          },
          () => scheduleDigest(organisationId, row.recipientId),
        ]);
      }),
    );
}

// Turns a journalled change into notifications, inside the transaction that
// wrote it: one row per recipient the rules name, none for a recipient who has
// the row already. Answers the work for after the commit (`publisher`).
export async function recordNotifications(
  mongo: NotificationsMongo,
  recorded: ActivityRecorded,
): Promise<AfterCommit | undefined> {
  const { activity, issue, comment, organisationId } = recorded;
  const fresh = await stillMembers(
    organisationId,
    await freshRecipients(mongo, recorded),
  );
  if (fresh.length === 0) return undefined;
  const created = await mongo.db.notifications.createMany(
    fresh.map(({ recipientId, kind, dedupeKey }) => ({
      recipientId,
      kind,
      dedupeKey,
      activityId: activity._id,
      projectId: issue.projectId,
      issueId: issue._id,
      issueKey: issue.key,
      issueTitle: issue.title.slice(0, TITLE_CLIP),
      actorId: activity.actorId,
      commentId: comment?._id ?? null,
    })),
  );
  return publisher(created, organisationId);
}
