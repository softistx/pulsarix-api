import type { ObjectId } from "mongodb";
import { exhausted } from "../../core/shared/errors";
import { retryWriteConflicts } from "../../core/shared/locked";
import { lockProject } from "../projects/public";
import {
  formNotFound,
  formNotPublished,
  formOfAnotherProject,
} from "./forms.errors";
import type { FormsMongo } from "./forms.registry";

// `write` puts a form on something outside this module (a widget key), and runs
// while the project is locked: `deleteForm` takes the same lock before it asks
// who uses the form, so one of the two waits for the other. The form must be a
// published one of that project; a refusal names the input `formId`.
// `write` is not part of the transaction (it may write another database), so a
// retried transaction does not run it again.
export function holdingPublishedForm<T>(
  mongo: FormsMongo,
  projectId: ObjectId,
  formId: ObjectId,
  write: () => Promise<T>,
): Promise<T> {
  let written: Promise<T> | undefined;
  return retryWriteConflicts(
    () =>
      mongo.transaction(async (tx) => {
        await lockProject(tx as never, projectId);
        const form = await (tx as FormsMongo).db.forms.findById(formId);
        if (!form) throw formNotFound("formId");
        if (!form.projectId.equals(projectId)) {
          throw formOfAnotherProject("formId");
        }
        if (!form.publishedVersionId) throw formNotPublished("formId");
        written ??= write();
        return written;
      }),
    exhausted,
  );
}
