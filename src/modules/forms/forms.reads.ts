import { assertInProject, idOrInvalid } from "../../core/shared/ids";
import { projectWrongProject } from "../projects/public";
import { formNotFound, formStale } from "./forms.errors";
import type { FormsMongo } from "./forms.registry";

// The form, which must be in `projectId`; `version` given, it must be the one
// stored.
export async function ownedForm(
  mongo: FormsMongo,
  id: string,
  projectId: string,
  version?: number | null,
) {
  const found = await mongo.db.forms.findById(idOrInvalid(id));
  if (!found) throw formNotFound();
  assertInProject(found.projectId, projectId, projectWrongProject);
  if (typeof version === "number" && found.version !== version) {
    throw formStale();
  }
  return found;
}
