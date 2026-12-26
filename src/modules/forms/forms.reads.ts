import type { ObjectId } from "mongodb";
import { idOrInvalid } from "../../core/shared/ids";
import { formArchived, formNotFound, formStale } from "./forms.errors";
import type { FormsMongo } from "./forms.registry";

// The organisation's form; `version` given, it must be the one stored.
export async function storedForm(
  mongo: FormsMongo,
  id: string,
  version?: number | null,
) {
  const found = await mongo.db.forms.findById(idOrInvalid(id));
  if (!found) throw formNotFound();
  if (typeof version === "number" && found.version !== version) {
    throw formStale();
  }
  return found;
}

// The form as a write reads it: an archived one takes none.
export async function writableForm(
  mongo: FormsMongo,
  id: string,
  version?: number | null,
) {
  const found = await storedForm(mongo, id, version);
  if (found.archivedAt) throw formArchived();
  return found;
}

// The project's link to the form, while it is linked.
export const activeLink = (
  mongo: FormsMongo,
  projectId: ObjectId,
  formId: ObjectId,
) => mongo.db.projectForms.findFirst({ projectId, formId, unlinkedAt: null });

// The form a project offers: linked to it and not archived.
export async function offeredForm(
  mongo: FormsMongo,
  projectId: ObjectId,
  formId: ObjectId,
) {
  if (!(await activeLink(mongo, projectId, formId))) return null;
  const form = await mongo.db.forms.findById(formId);
  return form && !form.archivedAt ? form : null;
}
