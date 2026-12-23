import type { AnyDb, ModuleMongo } from "../../config/db";
import type { AfterCommit } from "../../core/shared/after-commit";
import type { FieldChange } from "../../core/shared/changes";
import type { CommentDocument } from "../comments/public";
import type { IssueDocument } from "../issues/public";
import type { ActivityDocument } from "./activity.model";

// A row the journal has just written, with what it records, told to whoever
// registered for it (the notifications). It runs inside the same transaction as
// the change and the row, so what it writes commits or rolls back with them.
export interface ActivityRecorded {
  activity: ActivityDocument;
  organisationId: string;
  // The issue after the change (as it was, for a delete).
  issue: IssueDocument;
  // The comment, for a comment verb.
  comment: CommentDocument | null;
  changes: FieldChange[];
}

export type ActivityRecordedHandler = (
  mongo: AnyDb,
  recorded: ActivityRecorded,
) => Promise<AfterCommit | undefined>;

// The same handler for many rows of one write, for one that can take them with
// fewer writes than one call each.
export type ActivitiesRecordedHandler = (
  mongo: AnyDb,
  recorded: ActivityRecorded[],
) => Promise<AfterCommit | undefined>;

const handlers = new Map<
  ActivityRecordedHandler,
  ActivitiesRecordedHandler | undefined
>();

// Registers a handler; the returned function removes it.
export function registerActivityRecorded(
  handler: ActivityRecordedHandler,
  inBulk?: ActivitiesRecordedHandler,
): () => void {
  handlers.set(handler, inBulk);
  return () => {
    handlers.delete(handler);
  };
}

export async function activityRecorded(
  mongo: ModuleMongo<"activity">,
  recorded: ActivityRecorded,
): Promise<AfterCommit[]> {
  const later: AfterCommit[] = [];
  for (const handler of handlers.keys()) {
    const afterCommit = await handler(mongo as AnyDb, recorded);
    if (afterCommit) later.push(afterCommit);
  }
  return later;
}

export async function activitiesRecorded(
  mongo: ModuleMongo<"activity">,
  recorded: ActivityRecorded[],
): Promise<AfterCommit[]> {
  const later: AfterCommit[] = [];
  for (const [handler, inBulk] of handlers) {
    if (inBulk) {
      const afterCommit = await inBulk(mongo as AnyDb, recorded);
      if (afterCommit) later.push(afterCommit);
      continue;
    }
    for (const one of recorded) {
      const afterCommit = await handler(mongo as AnyDb, one);
      if (afterCommit) later.push(afterCommit);
    }
  }
  return later;
}
