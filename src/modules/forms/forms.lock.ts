import { DataError } from "@softistx/mongo";
import { ObjectId } from "mongodb";
import { exhausted } from "../../core/shared/errors";
import { retryWriteConflicts } from "../../core/shared/locked";
import { isProjectArchived, lockProject } from "../projects/public";
import { formProjectArchived } from "./forms.errors";
import type { FormsMongo } from "./forms.registry";

// Two writes that both create the lock document: one loses on `_id`.
const DUPLICATE_KEY = 11000;
const lostTheFirstLock = (error: unknown) =>
  error instanceof DataError && error.serverCode === DUPLICATE_KEY;

// Changes the organisation's one forms lock, so that two transactions that
// check the same limit, name or use of a form conflict, the loser running again.
export async function lockForms(tx: FormsMongo) {
  await tx.db.formLocks.upsert(
    { _id: "forms" },
    { token: new ObjectId().toHexString() },
  );
}

// `work` in a transaction holding the organisation's forms lock, which keeps
// the limits, the names and the draft's version true.
export function writingForms<T>(
  mongo: FormsMongo,
  work: (tx: FormsMongo) => Promise<T>,
): Promise<T> {
  return retryWriteConflicts(
    () =>
      mongo.transaction(async (tx) => {
        await lockForms(tx);
        return work(tx);
      }),
    exhausted,
    { beaten: lostTheFirstLock },
  );
}

// A write on a project's links: it holds the project's lock too, and an
// archived project takes none.
export function writingLinks<T>(
  mongo: FormsMongo,
  projectId: ObjectId,
  work: (tx: FormsMongo) => Promise<T>,
): Promise<T> {
  return writingForms(mongo, async (tx) => {
    await lockProject(tx, projectId);
    if (await isProjectArchived(tx, projectId)) throw formProjectArchived();
    return work(tx);
  });
}
