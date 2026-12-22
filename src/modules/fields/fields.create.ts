import type { ObjectId } from "mongodb";
import type { ModuleMongo } from "../../config/db";
import type { TemplateType } from "../projects/public";
import { fieldNameTaken, tooMany } from "./fields.errors";
import type {
  CustomFieldDocument,
  FieldKind,
  FieldOption,
} from "./fields.model";
import { foldedName, MAX_FIELDS } from "./fields.rules";

export type FieldsMongo = ModuleMongo<"fields">;

export interface NewFieldRow {
  projectId: ObjectId;
  // Trimmed, not blank.
  name: string;
  kind: FieldKind;
  options: FieldOption[];
  // Empty is every issue type.
  types: TemplateType[];
}

// All the project's fields, archived ones included.
export const projectFields = (mongo: FieldsMongo, projectId: ObjectId) =>
  mongo.db.customFields.findMany({ filter: { projectId } });

// Adds a field after the active ones, within the caller's transaction, which
// holds the project's lock; `fields` is what `projectFields` read in it.
export function createFieldIn(
  tx: FieldsMongo,
  fields: readonly CustomFieldDocument[],
  row: NewFieldRow,
): Promise<CustomFieldDocument> {
  const active = fields.filter((f) => !f.archivedAt).length;
  if (active >= MAX_FIELDS) throw tooMany("fields", MAX_FIELDS);
  const nameKey = foldedName(row.name);
  if (fields.some((f) => f.nameKey === nameKey)) {
    throw fieldNameTaken(row.name);
  }
  return tx.db.customFields.create({
    ...row,
    nameKey,
    types: [...new Set(row.types)],
    order: active,
  });
}
