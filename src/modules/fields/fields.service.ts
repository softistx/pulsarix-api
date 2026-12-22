import type { ModuleMongo } from "../../config/db";
import {
  exhausted,
  type FieldIssue,
  invalid,
  required,
} from "../../core/shared/errors";
import {
  assertInProject,
  idOrInvalid,
  wantedProject,
} from "../../core/shared/ids";
import { retryWriteConflicts } from "../../core/shared/locked";
import {
  lockProject,
  projectWrongProject,
  type TemplateType,
} from "../projects/public";
import {
  fieldArchived,
  fieldNameTaken,
  fieldNotFound,
  optionNotFound,
  tooMany,
} from "./fields.errors";
import type { CustomFieldDocument, FieldKind } from "./fields.model";
import {
  foldedName,
  MAX_FIELDS,
  MAX_OPTIONS,
  mergedOptions,
  type OptionInput,
  optionIssues,
} from "./fields.rules";

export type FieldsMongo = ModuleMongo<"fields">;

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

type Write<T> = (tx: FieldsMongo, fields: CustomFieldDocument[]) => Promise<T>;

const blankName: FieldIssue = {
  path: "name",
  code: "validation.errors.required",
};

// The custom fields of the organisation's projects. Every write is serialised
// on the project's lock, which keeps the limit, the names and the order true.
export class FieldsService {
  constructor(private readonly mongo: FieldsMongo) {}

  async create(input: CreateFieldInput): Promise<CustomFieldDocument> {
    const projectId = wantedProject(input.projectId);
    const name = input.name.trim();
    const options = input.options ?? [];
    const issues = optionIssues(input.kind, options);
    if (!name) issues.unshift(blankName);
    if (issues.length > 0) throw invalid(issues);
    if (options.length > MAX_OPTIONS) throw tooMany("options", MAX_OPTIONS);
    const merged = mergedOptions([], options);
    if (!merged) throw optionNotFound();
    return this.write(projectId, async (tx, fields) => {
      const active = fields.filter((f) => !f.archivedAt).length;
      if (active >= MAX_FIELDS) throw tooMany("fields", MAX_FIELDS);
      const nameKey = foldedName(name);
      if (fields.some((f) => f.nameKey === nameKey)) throw fieldNameTaken(name);
      return tx.db.customFields.create({
        projectId,
        name,
        nameKey,
        kind: input.kind,
        options: merged,
        types: [...new Set(input.types ?? [])],
        order: active,
      });
    });
  }

  async update(
    id: string,
    input: UpdateFieldInput,
    projectId: string,
  ): Promise<CustomFieldDocument> {
    const issues = required(input, ["name", "options", "types"]);
    const name = input.name?.trim();
    if (name === "") issues.push(blankName);
    if (issues.length > 0) throw invalid(issues);
    const found = await this.owned(id, projectId);
    return this.write(found.projectId, async (tx, fields) => {
      const field = this.among(fields, found.id);
      if (field.archivedAt) throw fieldArchived();
      const nameKey = name ? foldedName(name) : field.nameKey;
      if (fields.some((f) => f.id !== field.id && f.nameKey === nameKey)) {
        throw fieldNameTaken(name ?? field.name);
      }
      return tx.db.customFields.update(field._id, {
        ...(name && { name, nameKey }),
        ...(input.options && { options: this.options(field, input.options) }),
        ...(input.types && { types: [...new Set(input.types)] }),
      });
    });
  }

  // Sets the order of the active fields: `ids` are all of them, each once.
  async reorder(
    projectId: string,
    ids: string[],
  ): Promise<CustomFieldDocument[]> {
    const wanted = ids.map((id) => id.toLowerCase());
    return this.write(wantedProject(projectId), async (tx, fields) => {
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
      return this.renumber(tx, ordered);
    });
  }

  // Archives or brings back; a field already there is answered as it is. The
  // active ones are renumbered, a field brought back coming last.
  async setArchived(
    id: string,
    projectId: string,
    archived: boolean,
  ): Promise<CustomFieldDocument> {
    const found = await this.owned(id, projectId);
    return this.write(found.projectId, async (tx, fields) => {
      const field = this.among(fields, found.id);
      if (!!field.archivedAt === archived) return field;
      const others = fields
        .filter((f) => !f.archivedAt && f.id !== field.id)
        .sort((a, b) => a.order - b.order);
      if (!archived && others.length >= MAX_FIELDS) {
        throw tooMany("fields", MAX_FIELDS);
      }
      await this.renumber(tx, others);
      return tx.db.customFields.update(field._id, {
        archivedAt: archived ? new Date() : null,
        ...(!archived && { order: others.length }),
      });
    });
  }

  // The field, which must be in `projectId`.
  private async owned(id: string, projectId: string) {
    const found = await this.mongo.db.customFields.findById(idOrInvalid(id));
    if (!found) throw fieldNotFound();
    assertInProject(found.projectId, projectId, projectWrongProject);
    return found;
  }

  private among(fields: CustomFieldDocument[], id: string) {
    const field = fields.find((f) => f.id === id);
    if (!field) throw fieldNotFound();
    return field;
  }

  private options(field: CustomFieldDocument, inputs: OptionInput[]) {
    const issues = optionIssues(field.kind, inputs);
    if (issues.length > 0) throw invalid(issues);
    if (inputs.length > MAX_OPTIONS) throw tooMany("options", MAX_OPTIONS);
    const merged = mergedOptions(field.options, inputs);
    if (!merged) throw optionNotFound();
    return merged;
  }

  private async renumber(tx: FieldsMongo, fields: CustomFieldDocument[]) {
    const ordered: CustomFieldDocument[] = [];
    for (const [order, field] of fields.entries()) {
      ordered.push(
        field.order === order
          ? field
          : await tx.db.customFields.update(field._id, { order }),
      );
    }
    return ordered;
  }

  // `work` in a transaction holding the project's lock, with all its fields.
  private write<T>(
    projectId: CustomFieldDocument["projectId"],
    work: Write<T>,
  ) {
    return retryWriteConflicts(
      () =>
        this.mongo.transaction(async (tx) => {
          await lockProject(tx as never, projectId);
          const fields = await tx.db.customFields.findMany({
            filter: { projectId },
          });
          return work(tx as FieldsMongo, fields);
        }),
      exhausted,
    );
  }
}
