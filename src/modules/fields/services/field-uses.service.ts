import type { ObjectId } from "mongodb";
import { idOrInvalid, wantedProject } from "../../../core/shared/ids";
import {
  lockWritableProject,
  projectWrongProject,
  type TemplateType,
} from "../../projects/public";
import {
  fieldArchived,
  fieldNameTaken,
  fieldNotFound,
  tooMany,
} from "../fields.errors";
import { writingGlobal, writingProject } from "../fields.lock";
import type { CustomFieldDocument, ProjectField } from "../fields.model";
import { renumber } from "../fields.order";
import { type FieldsMongo, globalFields, projectFields } from "../fields.reads";
import {
  foldedName,
  heldPlaces,
  MAX_FIELDS,
  MAX_GLOBAL_FIELDS,
} from "../fields.rules";
import { usedField } from "../fields.utils";

// The global fields a project uses.
export class FieldUsesService {
  constructor(private readonly mongo: FieldsMongo) {}

  // Uses a global field in a project, after its active fields; one already
  // used is answered as it is.
  async use(
    fieldId: string,
    projectId: string,
    types: TemplateType[],
  ): Promise<ProjectField> {
    const project = wantedProject(projectId);
    const id = idOrInvalid(fieldId);
    return writingGlobal(this.mongo, async (tx) => {
      await lockWritableProject(tx, project);
      const field = await this.global(tx, id);
      const fields = await projectFields(tx, project);
      const used = fields.find((f) => f.id === field.id);
      if (used) return used;
      if (field.archivedAt) throw fieldArchived();
      if (fields.some((f) => f.nameKey === field.nameKey)) {
        throw fieldNameTaken(field.name);
      }
      if (heldPlaces(fields) >= MAX_FIELDS) {
        throw tooMany("fields", MAX_FIELDS);
      }
      const use = await tx.db.customFieldUses.create({
        projectId: project,
        fieldId: field._id,
        types: [...new Set(types)],
        order: fields.filter((f) => !f.archivedAt).length,
      });
      return usedField(field, use);
    });
  }

  async setTypes(
    fieldId: string,
    projectId: string,
    types: TemplateType[],
  ): Promise<ProjectField> {
    const project = wantedProject(projectId);
    const id = idOrInvalid(fieldId);
    return writingProject(this.mongo, project, async (tx) => {
      const field = this.used(await projectFields(tx, project), id);
      if (field.archivedAt) throw fieldArchived();
      const unique = [...new Set(types)];
      await tx.db.customFieldUses.updateMany(
        { projectId: project, fieldId: id },
        { types: unique },
      );
      return { ...field, types: unique };
    });
  }

  // Removes the use. The issues keep their values, hidden until the project
  // uses the field again.
  async stop(fieldId: string, projectId: string): Promise<boolean> {
    const project = wantedProject(projectId);
    const id = idOrInvalid(fieldId);
    return writingProject(this.mongo, project, async (tx) => {
      const fields = await projectFields(tx, project);
      const field = this.used(fields, id);
      await tx.db.customFieldUses.deleteMany({
        projectId: project,
        fieldId: id,
      });
      await renumber(
        tx,
        fields
          .filter((f) => !f.archivedAt && f.id !== field.id)
          .sort((a, b) => a.order - b.order),
      );
      return true;
    });
  }

  // Turns a project's own field into a global one the project uses, with the
  // same id, so that every issue keeps its value. One way.
  async makeGlobal(id: string, projectId: string): Promise<ProjectField> {
    const project = wantedProject(projectId);
    const fieldId = idOrInvalid(id);
    return writingGlobal(this.mongo, async (tx) => {
      await lockWritableProject(tx, project);
      const fields = await projectFields(tx, project);
      const field = fields.find((f) => f._id.equals(fieldId));
      if (!field) {
        if (await tx.db.customFields.findById(fieldId)) {
          throw projectWrongProject();
        }
        throw fieldNotFound();
      }
      if (field.global) return field;
      if (field.archivedAt) throw fieldArchived();
      await this.roomFor(tx, field.name);
      const updated = await tx.db.customFields.update(field._id, {
        projectId: null,
        types: [],
      });
      const use = await tx.db.customFieldUses.create({
        projectId: project,
        fieldId: field._id,
        types: field.types,
        order: field.order,
      });
      return usedField(updated, use);
    });
  }

  private async global(
    tx: FieldsMongo,
    id: ObjectId,
  ): Promise<CustomFieldDocument> {
    const field = await tx.db.customFields.findById(id);
    if (!field || field.projectId) throw fieldNotFound();
    return field;
  }

  private used(fields: ProjectField[], id: ObjectId) {
    const field = fields.find((f) => f.global && f._id.equals(id));
    if (!field) throw fieldNotFound();
    return field;
  }

  private async roomFor(tx: FieldsMongo, name: string) {
    const fields = await globalFields(tx);
    if (fields.filter((f) => !f.archivedAt).length >= MAX_GLOBAL_FIELDS) {
      throw tooMany("global", MAX_GLOBAL_FIELDS);
    }
    const nameKey = foldedName(name);
    if (fields.some((f) => f.nameKey === nameKey)) {
      throw fieldNameTaken(name, "organisation");
    }
  }
}
