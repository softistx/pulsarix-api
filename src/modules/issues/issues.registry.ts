import type { ObjectId } from "mongodb";
import type { StatusDocument } from "../projects/public";
import type { IssueType } from "./issues.model";
import type { IssuesMongo } from "./issues.types";

// What the sprints module registers into this one (sprints depends on issues,
// not the reverse). Asks the sprints module which sprint of a project is active, so that the
// issue list's `activeSprint` filter works without this module importing it
// (sprints depends on issues, not the reverse). The sprints module registers
// its own.
export type ActiveSprintOf = (
  mongo: IssuesMongo,
  projectId: ObjectId,
) => Promise<ObjectId | null>;

let source: ActiveSprintOf | null = null;

// Registers the reader; the returned function removes it.
export function registerActiveSprint(of: ActiveSprintOf): () => void {
  source = of;
  return () => {
    if (source === of) source = null;
  };
}

// The active sprint of the project, or null when there is none (or no sprints).
export async function activeSprintOf(
  mongo: IssuesMongo,
  projectId: ObjectId,
): Promise<ObjectId | null> {
  return source ? source(mongo, projectId) : null;
}

// Told when an edit takes an issue out of its sprint (its type no longer
// plans), so the sprints module snapshots the scope change of an active sprint.
export type SprintLeft = (
  mongo: IssuesMongo,
  sprintId: ObjectId,
  timeZone: string,
  now: Date,
) => Promise<void>;

let leftSource: SprintLeft | null = null;

// Registers the listener; the returned function removes it.
export function registerSprintLeft(on: SprintLeft): () => void {
  leftSource = on;
  return () => {
    if (leftSource === on) leftSource = null;
  };
}

export async function sprintLeft(
  mongo: IssuesMongo,
  sprintId: ObjectId,
  timeZone: string,
  now: Date,
): Promise<void> {
  if (leftSource) await leftSource(mongo, sprintId, timeZone, now);
}

// What the workflow module says of the statuses issues may take. Both are asked
// inside the writing transaction, the project locked.
export interface StatusGate {
  // Why a new issue of the type may not start in a status, or null.
  entry(
    mongo: IssuesMongo,
    projectId: ObjectId,
    type: IssueType,
  ): Promise<(status: StatusDocument) => Error | null>;
  // Throws when the issue may not move to `target`, a status of its project.
  move(
    mongo: IssuesMongo,
    issue: { projectId: ObjectId; type: IssueType; statusId: ObjectId },
    target: StatusDocument,
  ): Promise<void>;
}

let gate: StatusGate | null = null;

// Registers the gate; the returned function removes it.
export function registerStatusGate(of: StatusGate): () => void {
  gate = of;
  return () => {
    if (gate === of) gate = null;
  };
}

export async function entryRule(
  mongo: IssuesMongo,
  projectId: ObjectId,
  type: IssueType,
) {
  return gate ? gate.entry(mongo, projectId, type) : () => null;
}

export async function checkMove(
  mongo: IssuesMongo,
  issue: Parameters<StatusGate["move"]>[1],
  target: StatusDocument,
): Promise<void> {
  if (gate) await gate.move(mongo, issue, target);
}
