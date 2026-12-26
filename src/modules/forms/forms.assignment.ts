import type { ObjectId } from "mongodb";
import { lockProject } from "../projects/public";
import {
  formArchived,
  formNotFound,
  formNotPublished,
  formOfAnotherProject,
} from "./forms.errors";
import { writingForms } from "./forms.lock";
import { activeLink } from "./forms.reads";
import type { FormsMongo } from "./forms.registry";

// `write` puts a form on something outside this module (a widget key), and runs
// while the forms and the project are locked: deleting, archiving and unlinking
// take the same lock before they ask who uses the form, so one of the two waits
// for the other. The form must be a published one, linked to that project; a
// refusal names the input `formId`.
// `write` is not part of the transaction (it may write another database), so a
// retried transaction does not run it again.
export function holdingPublishedForm<T>(
  mongo: FormsMongo,
  projectId: ObjectId,
  formId: ObjectId,
  write: () => Promise<T>,
): Promise<T> {
  let written: Promise<T> | undefined;
  return writingForms(mongo, async (tx) => {
    await lockProject(tx, projectId);
    const form = await tx.db.forms.findById(formId);
    if (!form) throw formNotFound("formId");
    if (form.archivedAt) throw formArchived("formId");
    if (!(await activeLink(tx, projectId, formId))) {
      throw formOfAnotherProject("formId");
    }
    if (!form.publishedVersionId) throw formNotPublished("formId");
    written ??= write();
    return written;
  });
}
