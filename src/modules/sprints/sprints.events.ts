import type { ObjectId } from "mongodb";
import type { AnyDb } from "../../config/db";
import type { AfterCommit } from "../../core/shared/after-commit";

// A sprint that starts or closes, told to whoever registered for it (the
// automation rules). It runs inside the transaction of the start or the close.
export interface SprintEvent {
  organisationId: string;
  projectId: ObjectId;
  sprintId: ObjectId;
  event: "started" | "closed";
  // The issues in the sprint at that moment, in plan order: for a close, those
  // it moves on included.
  issueIds: ObjectId[];
}

export type SprintEventHandler = (
  mongo: AnyDb,
  sprint: SprintEvent,
) => Promise<AfterCommit | undefined>;

const handlers = new Set<SprintEventHandler>();

// Registers a handler; the returned function removes it.
export function registerSprintEvent(handler: SprintEventHandler): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

// Tells every handler; the work they leave for after the commit.
export async function sprintEvent(
  mongo: AnyDb,
  sprint: SprintEvent,
): Promise<AfterCommit[]> {
  const later: AfterCommit[] = [];
  for (const handler of handlers) {
    const after = await handler(mongo, sprint);
    if (after) later.push(after);
  }
  return later;
}
