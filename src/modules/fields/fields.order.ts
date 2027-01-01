import type { ProjectField } from "./fields.model";
import type { FieldsMongo } from "./fields.reads";

// Writes the order of a project's fields as listed, from 0: on the field for
// its own, on the use for a global one.
export async function renumber(
  tx: FieldsMongo,
  fields: readonly ProjectField[],
): Promise<ProjectField[]> {
  const ordered: ProjectField[] = [];
  for (const [order, field] of fields.entries()) {
    ordered.push({ ...field, order });
    if (field.order === order) continue;
    if (field.global) {
      await tx.db.customFieldUses.updateMany(
        { projectId: field.projectId, fieldId: field._id },
        { order },
      );
    } else {
      await tx.db.customFields.update(field._id, { order });
    }
  }
  return ordered;
}
