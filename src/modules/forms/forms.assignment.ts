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

// Refused unless the form is a published one, linked to that project; a refusal
// names the input `field`.
async function assertAssignable(
  tx: FormsMongo,
  projectId: ObjectId,
  formId: ObjectId,
  field: string,
) {
  const form = await tx.db.forms.findById(formId);
  if (!form) throw formNotFound(field);
  if (form.archivedAt) throw formArchived(field);
  if (!(await activeLink(tx, projectId, formId))) {
    throw formOfAnotherProject(field);
  }
  if (!form.publishedVersionId) throw formNotPublished(field);
}

// `write` puts forms on something outside this module (a widget key), and runs
// while the forms and the project are locked: deleting takes the same lock
// before it asks who uses the form, and archiving and unlinking before they
// change it, so one of the two waits for the other. A refusal names the input
// `formIds.<index>`.
// `write` is not part of the transaction (it may write another database), so a
// retried transaction does not run it again.
export function holdingPublishedForms<T>(
  mongo: FormsMongo,
  projectId: ObjectId,
  formIds: readonly ObjectId[],
  write: () => Promise<T>,
): Promise<T> {
  let written: Promise<T> | undefined;
  return writingForms(mongo, async (tx) => {
    await lockProject(tx, projectId);
    for (const [index, formId] of formIds.entries()) {
      await assertAssignable(tx, projectId, formId, `formIds.${index}`);
    }
    written ??= write();
    return written;
  });
}
