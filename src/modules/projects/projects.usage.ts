import type { ObjectId } from "mongodb";
import type { ModuleMongo } from "../../config/db";

export type ProjectsMongo = ModuleMongo<"projects">;

// Asks whether something outside this module still stands on a status. The
// issues module registers its own (A3) so that `deleteStatus` refuses a status
// that issues use (409 `projects.errors.status-in-use`) without this module
// importing it.
// It runs inside the deleting transaction (`mongo` is that transaction, and
// the project is locked), so an issue cannot land on the status meanwhile.
export type StatusUsage = (
  mongo: ProjectsMongo,
  statusId: string,
) => Promise<boolean>;

const usages = new Set<StatusUsage>();

// Registers a check; the returned function removes it.
export function registerStatusUsage(usage: StatusUsage): () => void {
  usages.add(usage);
  return () => {
    usages.delete(usage);
  };
}

export async function statusIsUsed(mongo: ProjectsMongo, statusId: string) {
  for (const usage of usages) {
    if (await usage(mongo, statusId)) return true;
  }
  return false;
}

// Tells something outside this module that a label is going, so that it stops
// carrying it (the issues module removes the label from its issues). It runs
// inside the deleting transaction.
export type LabelRemoval = (
  mongo: ProjectsMongo,
  labelId: string,
) => Promise<void>;

const removals = new Set<LabelRemoval>();

// Registers a removal; the returned function removes it.
export function registerLabelRemoval(removal: LabelRemoval): () => void {
  removals.add(removal);
  return () => {
    removals.delete(removal);
  };
}

export async function labelRemoved(mongo: ProjectsMongo, labelId: string) {
  for (const removal of removals) await removal(mongo, labelId);
}

// Asks whether sprints may be turned off for a project: the sprints module
// refuses (409 `sprints.errors.active-sprint`) while one is active. It runs
// inside the updating transaction, the project locked.
export type SprintsOffCheck = (
  mongo: ProjectsMongo,
  projectId: ObjectId,
) => Promise<void>;

const sprintsOffChecks = new Set<SprintsOffCheck>();

// Registers a check; the returned function removes it.
export function registerSprintsOffCheck(check: SprintsOffCheck): () => void {
  sprintsOffChecks.add(check);
  return () => {
    sprintsOffChecks.delete(check);
  };
}

export async function checkSprintsOff(
  mongo: ProjectsMongo,
  projectId: ObjectId,
) {
  for (const check of sprintsOffChecks) await check(mongo, projectId);
}

// Tells something outside this module that a project's key changed, so that it
// rewrites what it denormalised from it (the issues' keys). It runs inside the
// updating transaction, the project locked.
export type KeyChange = (
  mongo: ProjectsMongo,
  projectId: ObjectId,
  newKey: string,
) => Promise<void>;

const keyChanges = new Set<KeyChange>();

// Registers a listener; the returned function removes it.
export function registerKeyChange(change: KeyChange): () => void {
  keyChanges.add(change);
  return () => {
    keyChanges.delete(change);
  };
}

export async function keyChanged(
  mongo: ProjectsMongo,
  projectId: ObjectId,
  newKey: string,
) {
  for (const change of keyChanges) await change(mongo, projectId, newKey);
}

// Tells something outside this module that a status is going, so that it stops
// naming it (the workflows drop it). It runs inside the deleting transaction,
// the project locked.
export type StatusRemoval = (
  mongo: ProjectsMongo,
  projectId: ObjectId,
  statusId: string,
) => Promise<void>;

const statusRemovals = new Set<StatusRemoval>();

// Registers a removal; the returned function removes it.
export function registerStatusRemoval(removal: StatusRemoval): () => void {
  statusRemovals.add(removal);
  return () => {
    statusRemovals.delete(removal);
  };
}

export async function statusRemoved(
  mongo: ProjectsMongo,
  projectId: ObjectId,
  statusId: string,
) {
  for (const removal of statusRemovals) {
    await removal(mongo, projectId, statusId);
  }
}
