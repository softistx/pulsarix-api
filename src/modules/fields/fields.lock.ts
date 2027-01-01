import { DataError } from "@softistx/mongo";
import { ObjectId } from "mongodb";
import { exhausted } from "../../core/shared/errors";
import { retryWriteConflicts } from "../../core/shared/locked";
import { lockProject, lockWritableProject } from "../projects/public";
import type { FieldsMongo } from "./fields.reads";

// Two writes that both create the lock document: one loses on `_id`.
const DUPLICATE_KEY = 11000;
const lostTheFirstLock = (error: unknown) =>
  error instanceof DataError && error.serverCode === DUPLICATE_KEY;

function writing<T, M extends FieldsMongo = FieldsMongo>(
  mongo: M,
  work: (tx: M) => Promise<T>,
): Promise<T> {
  return retryWriteConflicts(
    () => mongo.transaction((tx) => work(tx as M)),
    exhausted,
    { beaten: lostTheFirstLock },
  );
}

// `work` holding the project's lock, which keeps its limit, its names and its
// order true. An archived project takes no write.
export const writingProject = <T>(
  mongo: FieldsMongo,
  projectId: ObjectId,
  work: (tx: FieldsMongo) => Promise<T>,
) =>
  writing(mongo, async (tx) => {
    await lockWritableProject(tx, projectId);
    return work(tx);
  });

// `work` holding the organisation's fields lock, which keeps the global fields'
// limit and names true. A write on a project takes its lock AFTER this one.
export const writingGlobal = <T, M extends FieldsMongo = FieldsMongo>(
  mongo: M,
  work: (tx: M) => Promise<T>,
) =>
  writing(mongo, async (tx) => {
    await tx.db.fieldLocks.upsert(
      { _id: "fields" },
      { token: new ObjectId().toHexString() },
    );
    return work(tx);
  });

// Locks the projects that use a global field, in id order, and answers their
// ids. Call it inside `writingGlobal`, so that no use is added meanwhile.
export async function lockUsingProjects(tx: FieldsMongo, fieldId: ObjectId) {
  const uses = await tx.db.customFieldUses.findMany({ filter: { fieldId } });
  const ids = uses
    .map((use) => use.projectId)
    .sort((a, b) => a.toHexString().localeCompare(b.toHexString()));
  for (const projectId of ids) await lockProject(tx, projectId);
  return ids;
}
