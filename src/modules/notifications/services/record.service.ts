import {
  type AfterCommit,
  runAfterCommit,
} from "../../../core/shared/after-commit";
import type { ActivityRecorded } from "../../activity/public";
import { stillMembers } from "../notifications.members";
import type { NotificationKind } from "../notifications.model";
import { recipientsOf } from "../notifications.rules";
import { handOver } from "./hand-over.service";
import type { NotificationsMongo } from "./notices.service";

export const TITLE_CLIP = 200;

type Wanted = {
  recipientId: string;
  kind: NotificationKind;
  dedupeKey: string;
  recorded: ActivityRecorded;
};
type Created = Awaited<
  ReturnType<NotificationsMongo["db"]["notifications"]["createMany"]>
>;

// The recipients the rules name for one journalled change.
function wantedBy(recorded: ActivityRecorded): Wanted[] {
  const { activity, issue, comment } = recorded;
  const recipients = recipientsOf({
    verb: activity.verb,
    actorId: activity.actorId,
    assigneeId: issue.assigneeId,
    watcherIds: issue.watcherIds,
    changes: recorded.changes,
    mentionIds: comment?.mentionIds ?? [],
  });
  const dedupeKey = (kind: NotificationKind) =>
    kind === "mention" && comment
      ? `mention:${comment.id}`
      : `activity:${activity.id}`;
  return [...recipients].map(([recipientId, kind]) => ({
    recipientId,
    kind,
    dedupeKey: dedupeKey(kind),
    recorded,
  }));
}

// The wanted rows nobody has yet (the same mention seen again on an edit).
async function fresh(
  mongo: NotificationsMongo,
  wanted: Wanted[],
): Promise<Wanted[]> {
  if (wanted.length === 0) return [];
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

const rowOf = ({ recipientId, kind, dedupeKey, recorded }: Wanted) => ({
  recipientId,
  kind,
  dedupeKey,
  activityId: recorded.activity._id,
  projectId: recorded.issue.projectId,
  issueId: recorded.issue._id,
  issueKey: recorded.issue.key,
  issueTitle: recorded.issue.title.slice(0, TITLE_CLIP),
  actorId: recorded.activity.actorId,
  commentId: recorded.comment?._id ?? null,
});

// The work for after the commit, for each new row: its hand-over to the notice
// centre, which publishes the live event (a sweep repairs what a crash or a
// failure leaves). Each row alone.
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
        await handOver(
          { core: coreMongo, mongo: after, organisationId },
          row._id,
        );
      }),
    );
}

// Turns the journalled changes of one write into notifications, inside its
// transaction: one row per recipient the rules name and change, none for a
// recipient who has the row already. Answers the work for after the commit
// (`publisher`).
export async function recordManyNotifications(
  mongo: NotificationsMongo,
  recorded: ActivityRecorded[],
): Promise<AfterCommit | undefined> {
  const organisationId = recorded[0]?.organisationId;
  if (!organisationId) return undefined;
  const wanted = await fresh(mongo, recorded.flatMap(wantedBy));
  const told = await stillMembers(organisationId, wanted);
  if (told.length === 0) return undefined;
  const created = await mongo.db.notifications.createMany(told.map(rowOf));
  return publisher(created, organisationId);
}

export function recordNotifications(
  mongo: NotificationsMongo,
  recorded: ActivityRecorded,
): Promise<AfterCommit | undefined> {
  return recordManyNotifications(mongo, [recorded]);
}
