import type { ObjectId } from "mongodb";
import type { ModuleMongo } from "../../config/db";
import type { ProjectField } from "./fields.model";
import { ownField, usedField } from "./fields.utils";

export type FieldsMongo = ModuleMongo<"fields">;

// THE fields of projects, archived ones included: each project's own, and the
// global ones it uses, as that project sees them. Every reader goes through
// this. One read at a time: it also runs inside transactions.
export async function fieldsOfProjects(
  mongo: FieldsMongo,
  projectIds: ObjectId[],
): Promise<ProjectField[]> {
  const filter = { projectId: { $in: projectIds } };
  const own = await mongo.db.customFields.findMany({ filter });
  const uses = await mongo.db.customFieldUses.findMany({ filter });
  const fields = own.flatMap((field) =>
    field.projectId ? [ownField(field, field.projectId)] : [],
  );
  if (uses.length === 0) return fields;
  const shared = await mongo.db.customFields.findMany({
    filter: { _id: { $in: uses.map((use) => use.fieldId) }, projectId: null },
  });
  const byId = new Map(shared.map((field) => [field.id, field]));
  return [
    ...fields,
    ...uses.flatMap((use) => {
      const field = byId.get(use.fieldId.toHexString());
      return field ? [usedField(field, use)] : [];
    }),
  ];
}

// All the fields of one project.
export const projectFields = (mongo: FieldsMongo, projectId: ObjectId) =>
  fieldsOfProjects(mongo, [projectId]);

// The organisation's global fields, archived ones included.
export const globalFields = (mongo: FieldsMongo) =>
  mongo.db.customFields.findMany({ filter: { projectId: null } });
