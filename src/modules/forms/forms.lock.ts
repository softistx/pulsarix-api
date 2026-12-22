import type { ObjectId } from "mongodb";
import { exhausted } from "../../core/shared/errors";
import { retryWriteConflicts } from "../../core/shared/locked";
import { isProjectArchived, lockProject } from "../projects/public";
import { formProjectArchived } from "./forms.errors";
import type { FormsMongo } from "./forms.registry";

// `work` in a transaction holding the project's lock, which keeps the limit,
// the names and the draft's version true. An archived project takes no write.
export function writingForms<T>(
  mongo: FormsMongo,
  projectId: ObjectId,
  work: (tx: FormsMongo) => Promise<T>,
): Promise<T> {
  return retryWriteConflicts(
    () =>
      mongo.transaction(async (tx) => {
        await lockProject(tx as never, projectId);
        if (await isProjectArchived(tx as never, projectId)) {
          throw formProjectArchived();
        }
        return work(tx as FormsMongo);
      }),
    exhausted,
  );
}
