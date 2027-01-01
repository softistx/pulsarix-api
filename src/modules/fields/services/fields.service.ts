import {
  type FieldIssue,
  invalid,
  required,
} from "../../../core/shared/errors";
import {
  assertInProject,
  idOrInvalid,
  wantedProject,
} from "../../../core/shared/ids";
import { projectWrongProject, type TemplateType } from "../../projects/public";
import { createFieldIn } from "../fields.create";
import {
  fieldArchived,
  fieldGlobal,
  fieldNameTaken,
  fieldNotFound,
  optionNotFound,
  tooMany,
} from "../fields.errors";
import { writingProject } from "../fields.lock";
import type { FieldKind, ProjectField } from "../fields.model";
import { renumber } from "../fields.order";
import { type FieldsMongo, projectFields } from "../fields.reads";
import {
  checkedOptions,
  foldedName,
  heldPlaces,
  MAX_FIELDS,
  MAX_OPTIONS,
  mergedOptions,
  type OptionInput,
  optionIssues,
} from "../fields.rules";
import { ownField } from "../fields.utils";

export type { FieldsMongo };

export interface CreateFieldInput {
  projectId: string;
  name: string;
  kind: FieldKind;
  options?: OptionInput[] | null;
  types?: TemplateType[] | null;
}

export interface UpdateFieldInput {
  name?: string | null;
  options?: OptionInput[] | null;
  types?: TemplateType[] | null;
}

const blankName: FieldIssue = {
  path: "name",
  code: "validation.errors.required",
};

// A project's fields. Every write is serialised on the project's lock; a global
// field it uses is only reordered here.
export class FieldsService {
  constructor(private readonly mongo: FieldsMongo) {}

  async create(input: CreateFieldInput): Promise<ProjectField> {
    const projectId = wantedProject(input.projectId);
    const name = input.name.trim();
    const options = input.options ?? [];
    const issues = optionIssues(input.kind, options);
    if (!name) issues.unshift(blankName);
    if (issues.length > 0) throw invalid(issues);
    if (options.length > MAX_OPTIONS) throw tooMany("options", MAX_OPTIONS);
    const merged = mergedOptions([], options);
    if (!merged) throw optionNotFound();
    return writingProject(this.mongo, projectId, async (tx) =>
      createFieldIn(tx, await projectFields(tx, projectId), {
        projectId,
        name,
        kind: input.kind,
        options: merged,
        types: input.types ?? [],
      }),
    );
  }

  async update(
    id: string,
    input: UpdateFieldInput,
    projectId: string,
  ): Promise<ProjectField> {
    const issues = required(input, ["name", "options", "types"]);
    const name = input.name?.trim();
    if (name === "") issues.push(blankName);
    if (issues.length > 0) throw invalid(issues);
    return this.writingOwn(id, projectId, async (tx, field, fields) => {
      if (field.archivedAt) throw fieldArchived();
      const nameKey = name ? foldedName(name) : field.nameKey;
      if (fields.some((f) => f.id !== field.id && f.nameKey === nameKey)) {
        throw fieldNameTaken(name ?? field.name);
      }
      const updated = await tx.db.customFields.update(field._id, {
        ...(name && { name, nameKey }),
        ...(input.options && {
          options: checkedOptions(field, input.options),
        }),
        ...(input.types && { types: [...new Set(input.types)] }),
      });
      return ownField(updated, field.projectId);
    });
  }

  // Sets the order of the active fields, own and global: `ids` are all of them,
  // each once.
  async reorder(projectId: string, ids: string[]): Promise<ProjectField[]> {
    const wanted = ids.map((id) => id.toLowerCase());
    const id = wantedProject(projectId);
    return writingProject(this.mongo, id, async (tx) => {
      const fields = await projectFields(tx, id);
      if (fields.some((f) => f.archivedAt && wanted.includes(f.id))) {
        throw fieldArchived();
      }
      const active = new Map(
        fields.filter((f) => !f.archivedAt).map((f) => [f.id, f]),
      );
      const ordered = wanted.flatMap((id) => active.get(id) ?? []);
      const same =
        new Set(wanted).size === ids.length &&
        ids.length === active.size &&
        ordered.length === ids.length;
      if (!same) {
        throw invalid([{ path: "ids", code: "validation.errors.invalid" }]);
      }
      return renumber(tx, ordered);
    });
  }

  // Archives or brings back; a field already there is answered as it is. The
  // active ones are renumbered, a field brought back coming last.
  async setArchived(
    id: string,
    projectId: string,
    archived: boolean,
  ): Promise<ProjectField> {
    return this.writingOwn(id, projectId, async (tx, field, fields) => {
      if (!!field.archivedAt === archived) return field;
      const rest = fields.filter((f) => f.id !== field.id);
      if (!archived && heldPlaces(rest) >= MAX_FIELDS) {
        throw tooMany("fields", MAX_FIELDS);
      }
      const others = rest
        .filter((f) => !f.archivedAt)
        .sort((a, b) => a.order - b.order);
      await renumber(tx, others);
      const updated = await tx.db.customFields.update(field._id, {
        archivedAt: archived ? new Date() : null,
        ...(!archived && { order: others.length }),
      });
      return ownField(updated, field.projectId);
    });
  }

  // `work` on a field of the project's own, under its lock, with all the
  // project's fields. A global field it uses is refused, and so is any other.
  private async writingOwn<T>(
    id: string,
    projectId: string,
    work: (
      tx: FieldsMongo,
      field: ProjectField,
      fields: ProjectField[],
    ) => Promise<T>,
  ): Promise<T> {
    const found = await this.mongo.db.customFields.findById(idOrInvalid(id));
    if (!found) throw fieldNotFound();
    const project = wantedProject(projectId);
    if (found.projectId) {
      assertInProject(found.projectId, projectId, projectWrongProject);
    }
    return writingProject(this.mongo, project, async (tx) => {
      const fields = await projectFields(tx, project);
      const field = fields.find((f) => f.id === found.id);
      if (!field) throw projectWrongProject();
      if (field.global) throw fieldGlobal();
      return work(tx, field, fields);
    });
  }
}
