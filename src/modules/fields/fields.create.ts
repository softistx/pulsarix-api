import type { ObjectId } from "mongodb";
import type { TemplateType } from "../projects/public";
import { fieldNameTaken, tooMany } from "./fields.errors";
import type { FieldKind, FieldOption, ProjectField } from "./fields.model";
import type { FieldsMongo } from "./fields.reads";
import { foldedName, heldPlaces, MAX_FIELDS } from "./fields.rules";
import { ownField } from "./fields.utils";

export interface NewFieldRow {
  projectId: ObjectId;
  // Trimmed, not blank.
  name: string;
  kind: FieldKind;
  options: FieldOption[];
  // Empty is every issue type.
  types: TemplateType[];
}

// Adds a field after the active ones, within the caller's transaction, which
// holds the project's lock; `fields` is what `projectFields` read in it.
export async function createFieldIn(
  tx: FieldsMongo,
  fields: readonly ProjectField[],
  row: NewFieldRow,
): Promise<ProjectField> {
  if (heldPlaces(fields) >= MAX_FIELDS) throw tooMany("fields", MAX_FIELDS);
  const nameKey = foldedName(row.name);
  if (fields.some((f) => f.nameKey === nameKey)) {
    throw fieldNameTaken(row.name);
  }
  const created = await tx.db.customFields.create({
    ...row,
    nameKey,
    types: [...new Set(row.types)],
    order: fields.filter((f) => !f.archivedAt).length,
  });
  return ownField(created, row.projectId);
}
